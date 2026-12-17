# Procedural references: vehicles, interiors, props, machines, weapons, gameplay, sports, space (prp)

Date: 2026-12-17. Tree: `tree-prp.txt` (70 groups). Machine-readable copy: `prp.json` (JSON-SHAPE.md).

## Summary

1. Most of this area is `generator` work: furniture, vehicles, containers, lighting, weapons and gameplay pieces are families of a few parametric shapes (lofts, lathe profiles, box carcasses, tube frames, part kits); `kit` for cabinets, station modules, conveyors, barriers; `shader` for planets, energy and hazards; `source` only for food, statuettes, armour scans (CC0 museums, Poly Haven, Kenney/KayKit).
2. Best port target: Infinigen (BSD-3) indoor factories (sofa, chairs, beds, tables, shelves, kitchen cabinets, appliances, bath, tableware, lamps) are Python that builds Blender geometry-node trees; dump those trees with Blender and run them in our GN 5.2.2 evaluator, port the Python sampling to TS. Infinigen Indoors' constraint solver is the reference for room layout.
3. JS CAD for props is solid: manifold-3d (Apache-2.0, already in stack), replicad (MIT; its opencascade.js core is LGPL-2.1), JSCAD (MIT), three-bvh-csg (MIT); BOSL2 (BSD-2) is the best maths to port (gears, threads, sweeps). Avoid bundling GPL (openscad-wasm, NopSCADlib, OpenRocket) and NOSA (OpenVSP): reference or sandbox tools only.
4. Licence flags: Quaternius packs are CC0 per their pack pages (corrected 2026-12-17); ATISS, DiffuScene, ShapeAssembly, ABO, DrivAerNet data and 3D-FRONT are non-commercial or no-sublicence; Ship-D hulls are CC0, Kenney and KayKit are CC0, The Met Open Access 3D/images are CC0.
5. Dimensions come from specs/books, not libraries: Neufert (6th ed. 2023), BIFMA X5.1, ETRTO 2026 tyre codes, ISO 668 containers, IFAB 2026/27, FIBA 2026 equipment, ITF 2026, World Athletics facilities manual, FIDE equipment rules (2026). 34 new scene-scale composites are listed (furnished rooms, office floor, warehouse, parked lot, spaceship deck, etc.).

Verification: GitHub API was blocked here, so every repo was checked by shallow `git clone` (LICENSE file + last commit date) and npm by the registry JSON; specs and packs by their official pages or search results. Rows marked `unverified (not opened)` were not opened this session.


## vehicles

### cars — Cars
Method: generator (+ kit); One lofted-body generator (wheelbase, track, overhangs, roof/greenhouse, body style) covers all 15; wheels, lamps, mirrors are a shared parts kit.
Signature/hard parts: Fair body surface with panel lines and wheel arches (loft + OpenSubdiv), glazing as its own material, tyres from ETRTO size codes; future-car needs a free-form preset.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| three.js examples/jsm/generators | library | MIT | JS (three.js r187) | dev branch 2026-12-17 | CarGenerator (lofted sedan/SUV/taxi), Bench, Hydrant, Streetlight, Trafficlight, Trashcan, City/Forest/Tree/Terrain generators | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| ETRTO Standards Manual 2026 | spec | paid standard (cite dimensions only) | - | 2026 edition | tyre/rim size designations for car, truck, agricultural, motorcycle, bicycle tyres | reference | https://www.etrto.org/publications/available/standards-manual/ |
| UCI Automobile dataset (Schlimmer 1985) | dataset | CC BY 4.0 | CSV | static (1985 data) | 205 cars: wheelbase, length, width, height, body style | reference | https://archive.ics.uci.edu/dataset/10/automobile |
| DrivAerNet++ (Elrefaie et al., NeurIPS 2024 D&B) | dataset | data CC BY-NC 4.0 (flag); code MIT | Python | arXiv 2406.09624 | 8K parametric car bodies (fastback/notchback/estate) with morph params | reference | https://github.com/Mohamedelrefaie/DrivAerNet |
| replicad | library | MIT (wraps opencascade.js: LGPL-2.1) | JS/TS (OCCT WASM) | v1.2.2, 2026-12-09 (npm); repo 2026-12-09 | B-rep fillets, chamfers, lofts, sweeps, revolve, shell; STEP/STL out | wrap | https://github.com/sgenoud/replicad |
| Manifold (manifold-3d) | library | Apache-2.0 | JS/WASM (C++) | v4.0.0, 2026-12-09 (npm) | robust booleans, hull, Minkowski, smooth/refine; already in our stack | wrap | https://github.com/elalish/manifold |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### trucks — Trucks
Method: generator (+ kit); Cab + chassis/axle-layout generator; bodies (box, tanker, tipper, ladder, crane boom, log bunks) as swappable kit modules.
Signature/hard parts: Axle configs (4x2..8x4), articulation for semi, legal envelope (2.55 m wide); service liveries via materials.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Council Directive 96/53/EC (max. vehicle dimensions in the EU) | spec | EU law, free | - | unverified (not opened) | max length/width/height for trucks, buses, articulated vehicles | reference | https://eur-lex.europa.eu/eli/dir/1996/53/oj |
| ETRTO Standards Manual 2026 | spec | paid standard (cite dimensions only) | - | 2026 edition | tyre/rim size designations for car, truck, agricultural, motorcycle, bicycle tyres | reference | https://www.etrto.org/publications/available/standards-manual/ |
| three.js examples/jsm/generators | library | MIT | JS (three.js r187) | dev branch 2026-12-17 | CarGenerator (lofted sedan/SUV/taxi), Bench, Hydrant, Streetlight, Trafficlight, Trashcan, City/Forest/Tree/Terrain generators | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Manifold (manifold-3d) | library | Apache-2.0 | JS/WASM (C++) | v4.0.0, 2026-12-09 (npm) | robust booleans, hull, Minkowski, smooth/refine; already in our stack | wrap | https://github.com/elalish/manifold |

### buses — Buses
Method: generator; Rounded box loft with window-bay rhythm, door count/side, deck count and trolley poles as params.
Signature/hard parts: Window bay repetition and glazing bands; articulated/bendy variant; trolley pole contact.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Council Directive 96/53/EC (max. vehicle dimensions in the EU) | spec | EU law, free | - | unverified (not opened) | max length/width/height for trucks, buses, articulated vehicles | reference | https://eur-lex.europa.eu/eli/dir/1996/53/oj |
| three.js examples/jsm/generators | library | MIT | JS (three.js r187) | dev branch 2026-12-17 | CarGenerator (lofted sedan/SUV/taxi), Bench, Hydrant, Streetlight, Trafficlight, Trashcan, City/Forest/Tree/Terrain generators | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0 per pack page (corrected 2026-12-17: QAL covers only assets released under it) | GLB/FBX | site checked 2026-12-17 | cars, trains, ships, tanks, spaceships, furniture, guns, platformer kits | avoid | https://quaternius.com/license.html |

### two-wheelers — Two-wheelers
Method: generator; Tube-frame generator: frame graph (head/seat angles, stack/reach) swept with tube profiles; spoked or cast wheels instanced.
Signature/hard parts: Thin tubes and spokes need LOD (spokes to alpha disc); rickshaw/golf-cart share a small-chassis preset.
Asset overrides: `rickshaw` one-off (Cultural variants (cycle, auto, pulled) are bespoke bodies on the tube-frame chassis).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| ETRTO Standards Manual 2026 | spec | paid standard (cite dimensions only) | - | 2026 edition | tyre/rim size designations for car, truck, agricultural, motorcycle, bicycle tyres | reference | https://www.etrto.org/publications/available/standards-manual/ |
| BOSL2 (OpenSCAD library) | library | BSD-2-Clause | OpenSCAD | commit 2026-12-16 | gears (involute, rack, worm), threads, hinges, rounding, path_sweep, skin, beziers, joiners | port | https://github.com/BelfrySCAD/BOSL2 |
| JSCAD (@jscad/modeling) | library | MIT | JS | v2.13.0, 2026-02-22 (npm); repo 2026-11-29 | CSG primitives, extrude linear/rotate/along path, hull, expand/offset | port | https://github.com/jscad/OpenJSCAD.org |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### construction-vehicles — Construction vehicles
Method: generator (+ rigged); Chassis generator (wheels or tracks) + articulated attachment kit (boom/stick/bucket, blade, drum, mast) with real joint hierarchy.
Signature/hard parts: Articulation pivots for animation, track links (instanced along a closed path); little open parametric reference beyond manufacturer spec sheets.
Asset overrides: `tower-crane` kit (Lattice mast sections + jib modules on a fixed grid); `mobile-crane` generator+rigged (Telescopic boom with nested sections).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| urdf-loaders (urdf-loader) | library | Apache-2.0 | JS (three.js) | v0.13.1, 2026-07-08; repo 2026-12-17 | load articulated URDF robots with joints in three.js | wrap | https://github.com/gkjohnson/urdf-loaders |
| robot_descriptions.py | dataset | Apache-2.0 list; each robot model has its own licence (check) | Python index of URDF/MJCF | commit 2026-12-15 | index of 100+ arm/mobile robot models (UR, Franka, KUKA ...) | wrap | https://github.com/robot-descriptions/robot_descriptions.py |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Manifold (manifold-3d) | library | Apache-2.0 | JS/WASM (C++) | v4.0.0, 2026-12-09 (npm) | robust booleans, hull, Minkowski, smooth/refine; already in our stack | wrap | https://github.com/elalish/manifold |
| ETRTO Standards Manual 2026 | spec | paid standard (cite dimensions only) | - | 2026 edition | tyre/rim size designations for car, truck, agricultural, motorcycle, bicycle tyres | reference | https://www.etrto.org/publications/available/standards-manual/ |

### farm-vehicles — Farm vehicles
Method: generator (+ kit); Tractor generator (big rear/small front wheels, cab, hood) + implement kit (plough, seeder, baler, trailer).
Signature/hard parts: Lug tyre treads (normal map vs geometry by LOD); combine header/auger as hinged parts.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| ETRTO Standards Manual 2026 | spec | paid standard (cite dimensions only) | - | 2026 edition | tyre/rim size designations for car, truck, agricultural, motorcycle, bicycle tyres | reference | https://www.etrto.org/publications/available/standards-manual/ |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Manifold (manifold-3d) | library | Apache-2.0 | JS/WASM (C++) | v4.0.0, 2026-12-09 (npm) | robust booleans, hull, Minkowski, smooth/refine; already in our stack | wrap | https://github.com/elalish/manifold |

### rail-vehicles — Rail vehicles
Method: generator (+ kit); Car-body extrusion on a loading-gauge cross-section + bogie/coupler kit; locomotive types as presets.
Signature/hard parts: Standard gauge 1435 mm alignment with track kit, window/door rhythm, pantograph; steam loco is a one-off-heavy preset.
Asset overrides: `ore-cart` one-off (Small mine cart; shares the props containers look).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0 per pack page (corrected 2026-12-17: QAL covers only assets released under it) | GLB/FBX | site checked 2026-12-17 | cars, trains, ships, tanks, spaceships, furniture, guns, platformer kits | avoid | https://quaternius.com/license.html |
| three.js examples/jsm/generators | library | MIT | JS (three.js r187) | dev branch 2026-12-17 | CarGenerator (lofted sedan/SUV/taxi), Bench, Hydrant, Streetlight, Trafficlight, Trashcan, City/Forest/Tree/Terrain generators | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |

### watercraft — Watercraft
Method: generator (+ one-off); Hull generator from a parametric lines definition (Ship-D-style 45 params or Wigley for simple hulls) + deck/superstructure kit; historic craft are bespoke one-offs on the same hull core.
Signature/hard parts: Fair hull surfaces, waterline placement, sails/rigging (cloth sim, ropes as instanced curves), LOD of rigging.
Asset overrides: `sailing-ship` one-off+simulation (Age-of-sail hull from Chapman lines; sails by cloth sim; rigging curves); `longship` one-off (Clinker-built hull; Viking era style set); `junk` one-off (Battened sails and flat stern; Chinese style set); `gondola` one-off (Asymmetric hull, Venetian ferro).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Ship-D hull dataset (Bagazinski & Ahmed 2023) | dataset | CC0-1.0 (Harvard Dataverse) | Python + meshes | Dataverse v1 2024-07-12; repo 2025-01-29; arXiv 2305.08279 | 30K hulls from a 45-parameter hull parameterisation (bow, stern, bulb, midship) | port | https://github.com/noahbagz/ShipD |
| Bagazinski & Ahmed, Ship-D: Ship Hull Dataset for Design Optimization using ML, 2023 | paper | paper | - | arXiv 2305.08279 | the 45-parameter hull definition behind Ship-D | port | https://arxiv.org/abs/2305.08279 |
| Wigley hull: Wigley, Proc. Royal Society A 144 (1934) | paper | public formula | formula | 1934 (DOI checked via Crossref) | analytic parabolic hull y = B/2 (1-(2x/L)^2)(1-(z/T)^2) | port | https://doi.org/10.1098/rspa.1934.0039 |
| af Chapman, Architectura Navalis Mercatoria (1768) | book | public domain (1768) | plates | unverified (not opened) | lines plans of 18th-c. merchant ships, frigates, boats | reference | https://en.wikipedia.org/wiki/Fredrik_Henrik_af_Chapman |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| replicad | library | MIT (wraps opencascade.js: LGPL-2.1) | JS/TS (OCCT WASM) | v1.2.2, 2026-12-09 (npm); repo 2026-12-09 | B-rep fillets, chamfers, lofts, sweeps, revolve, shell; STEP/STL out | wrap | https://github.com/sgenoud/replicad |

### aircraft — Aircraft
Method: generator; Wing/fuselage/nacelle component generator as in OpenVSP: planform params + NACA sections lofted, fuselage cross-section loft, rotors as blade arrays.
Signature/hard parts: Airfoil loft fairing into fuselage (wing root fillet), propeller/rotor blur LOD; balloon/airship are envelope-of-revolution presets.
Asset overrides: `hot-air-balloon` generator (Gore-segmented envelope of revolution + basket); `airship` generator (Ellipsoid envelope + gondola + fins).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| OpenVSP (NASA) | tool | NOSA 1.3 (flag: not GPL-compatible; run as tool, do not bundle) | C++ with Python API | commit 2026-11-23 | parametric aircraft: wings, fuselage, nacelles, rotors, airfoils; 'Airshow' model gallery | reference | https://github.com/OpenVSP/OpenVSP |
| NACA 4-digit airfoils: Jacobs, Ward, Pinkerton, The characteristics of 78 related airfoil sections, NACA Report 460 (1933) | spec | US public domain | formula | 1933 (NTRS record checked) | closed-form thickness and camber lines for wing sections | port | https://ntrs.nasa.gov/citations/19930091108 |
| NASA 3D Resources | asset-pack | NASA: 'free and without copyright'; NASA media guidelines (no logos/endorsement) | GLB/OBJ/STL | repo commit 2025-06-03 | spacecraft, rovers, ISS modules, asteroids, planetary surfaces | wrap | https://github.com/nasa/NASA-3D-Resources |
| Smithsonian Open Access / 3D | dataset | CC0 (not opened this session: unverified) | images, 3D | unverified | aircraft, spacecraft, artefacts (3d.si.edu) | wrap | https://www.si.edu/openaccess |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### military-vehicles — Military vehicles
Method: generator (+ kit); Reuse the car/truck, aircraft and hull generators with military presets; turrets, barrels, tracks and armour plates as a kit.
Signature/hard parts: Faceted armour reads best as low-poly planar plates (B-rep chamfers); keep era sets consistent (WW2 vs modern).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| OpenVSP (NASA) | tool | NOSA 1.3 (flag: not GPL-compatible; run as tool, do not bundle) | C++ with Python API | commit 2026-11-23 | parametric aircraft: wings, fuselage, nacelles, rotors, airfoils; 'Airshow' model gallery | reference | https://github.com/OpenVSP/OpenVSP |
| Ship-D hull dataset (Bagazinski & Ahmed 2023) | dataset | CC0-1.0 (Harvard Dataverse) | Python + meshes | Dataverse v1 2024-07-12; repo 2025-01-29; arXiv 2305.08279 | 30K hulls from a 45-parameter hull parameterisation (bow, stern, bulb, midship) | port | https://github.com/noahbagz/ShipD |
| Quaternius packs | asset-pack | CC0 per pack page (corrected 2026-12-17: QAL covers only assets released under it) | GLB/FBX | site checked 2026-12-17 | cars, trains, ships, tanks, spaceships, furniture, guns, platformer kits | avoid | https://quaternius.com/license.html |
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| Manifold (manifold-3d) | library | Apache-2.0 | JS/WASM (C++) | v4.0.0, 2026-12-09 (npm) | robust booleans, hull, Minkowski, smooth/refine; already in our stack | wrap | https://github.com/elalish/manifold |

### historic-vehicles — Historic vehicles
Method: generator (+ one-off); Wooden cart generator (spoked wheel, axle, bed, shafts) covers carts, wagons, carriages, chariots; siege engines from Vitruvius' module proportions.
Signature/hard parts: Wood joinery detail at LOD0, canvas cover (cloth sim) on covered-wagon, rigging for horse attachment.
Asset overrides: `covered-wagon` generator+simulation (Canvas bonnet by cloth over hoops).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Vitruvius, Ten Books on Architecture (Morgan tr. 1914), Book X | book | public domain (US), Gutenberg #20239 | text | Gutenberg | catapult/ballista proportions from a calibre module; water wheels, water screw, Ctesibius pump, hoists | port | https://www.gutenberg.org/ebooks/20239 |
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |

### space-vehicles — Space vehicles
Method: generator (+ kit); Rockets/capsules by lathe profiles (OpenRocket nose-cone equations) + stage kit; sci-fi ships by an extrude/greeble grammar like SpaceshipGenerator.
Signature/hard parts: Greeble density vs tri budget (instancing, normal maps at LOD1+), readable silhouettes; real craft (shuttle, lander) as NASA-sourced references.
Asset overrides: `satellite` generator (Bus box + solar panel arrays + dishes); `ufo` generator (Saucer by revolve profile).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| SpaceshipGenerator (a1studmuffin) | library | MIT | Blender Python | commit 2020-12-23 (stale) | hull by repeated face extrude/scale; greebles, engines, antennas, panel materials | port | https://github.com/a1studmuffin/SpaceshipGenerator |
| blender_spaceship_generator (ldo fork) | library | MIT | Blender 2.8+ Python | commit 2022-10-17 | updated port of the same algorithm | reference | https://github.com/ldo/blender_spaceship_generator |
| OpenRocket | tool | GPL-3.0 (flag: do not bundle) | Java | commit 2026-12-04 | nose-cone shape equations (ogive, Von Karman, parabolic), fins, component database | reference | https://github.com/openrocket/openrocket |
| NASA 3D Resources | asset-pack | NASA: 'free and without copyright'; NASA media guidelines (no logos/endorsement) | GLB/OBJ/STL | repo commit 2025-06-03 | spacecraft, rovers, ISS modules, asteroids, planetary surfaces | wrap | https://github.com/nasa/NASA-3D-Resources |
| starshipwright | library | MIT | JS | npm 1.1.2 2020-12-22; repo 2024-11-15 | 2D top-down ship sprites only (silhouettes) | reference | https://github.com/joseprio/starshipwright |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0 per pack page (corrected 2026-12-17: QAL covers only assets released under it) | GLB/FBX | site checked 2026-12-17 | cars, trains, ships, tanks, spaceships, furniture, guns, platformer kits | avoid | https://quaternius.com/license.html |

### scifi-ground — Sci-fi ground vehicles
Method: generator (+ one-off); Reuse the greeble grammar on car/truck chassis; mech is rigged.
Signature/hard parts: Hover effects as shaders; mech needs a walking rig and IK.
Asset overrides: `mech` rigged+one-off (Bipedal walker: skeleton, IK feet, armour shells).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| SpaceshipGenerator (a1studmuffin) | library | MIT | Blender Python | commit 2020-12-23 (stale) | hull by repeated face extrude/scale; greebles, engines, antennas, panel materials | port | https://github.com/a1studmuffin/SpaceshipGenerator |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |

### service-vehicles — Service vehicles
Method: generator (+ kit); Truck/car chassis presets + attachment kit (plough blade, brushes, mower deck, tow bar).
Signature/hard parts: Attachment pivots; snowmobile/ice-resurfacer need small bespoke bodies.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| ETRTO Standards Manual 2026 | spec | paid standard (cite dimensions only) | - | 2026 edition | tyre/rim size designations for car, truck, agricultural, motorcycle, bicycle tyres | reference | https://www.etrto.org/publications/available/standards-manual/ |
| three.js examples/jsm/generators | library | MIT | JS (three.js r187) | dev branch 2026-12-17 | CarGenerator (lofted sedan/SUV/taxi), Bench, Hydrant, Streetlight, Trafficlight, Trashcan, City/Forest/Tree/Terrain generators | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |


## interiors

### living-room — Living room
Method: generator (+ graph); Per-family seeded generators (sofa, armchair, tables, shelves, TV stand) port well from Infinigen's geometry-node factories; sizes from Neufert/Panero.
Signature/hard parts: Soft upholstery (rounded boxes + subdivision, cushions), fabric materials; piano and fireplace are bespoke.
Asset overrides: `curtains` simulation (Cloth drape on a rail, baked); `rug` generator+shader (Flat mesh; pattern in material); `wall-art` source+generator (Frame generator + CC0 public-domain paintings (Met)); `piano` one-off (Bespoke upright/grand with lid params).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| Raistrick et al., Infinigen Indoors: Photorealistic Indoor Scenes using Procedural Generation, CVPR 2024 | paper | paper; code BSD-3 | - | 2024 (arXiv 2406.11824) | constraint language + solver for furnishing rooms; indoor asset factories | port | https://arxiv.org/abs/2406.11824 |
| Neufert, Architects' Data, 6th ed. (Wiley 2023) | book | copyright book (cite dimensions) | - | 6th ed. 2023 (5th 2019) | room/furniture clearances, kitchens, bathrooms, offices, classrooms, hospitals, churches, sports | reference | https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/architects-39-data-978-1-119-87394-5 |
| Panero & Zelnik, Human Dimension and Interior Space (1979) | book | copyright book | - | unverified (not opened) | anthropometric tables for seating, tables, beds, counters | reference | https://openlibrary.org/search?q=Human+Dimension+and+Interior+Space |
| ShapeAssembly (Jones et al., SIGGRAPH Asia 2020) | paper | Brown Univ. licence: no commercial use (flag) | Python | repo commit 2023-05-05; arXiv 2009.08026 | furniture as cuboid-assembly programs (chairs, tables, storage) | reference | https://github.com/rkjones4/ShapeAssembly |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |

### bedroom — Bedroom
Method: generator; Bed/frame/mattress/pillow and case goods (wardrobe, dresser, nightstand) as box-carcass generators with drawers/doors kit.
Signature/hard parts: Bedding drape (cloth sim bake), drawer/door articulation for games.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| Neufert, Architects' Data, 6th ed. (Wiley 2023) | book | copyright book (cite dimensions) | - | 6th ed. 2023 (5th 2019) | room/furniture clearances, kitchens, bathrooms, offices, classrooms, hospitals, churches, sports | reference | https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/architects-39-data-978-1-119-87394-5 |
| Panero & Zelnik, Human Dimension and Interior Space (1979) | book | copyright book | - | unverified (not opened) | anthropometric tables for seating, tables, beds, counters | reference | https://openlibrary.org/search?q=Human+Dimension+and+Interior+Space |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Raistrick et al., Infinite Photorealistic Worlds using Procedural Generation, CVPR 2023 | paper | paper; code BSD-3 | - | 2023 (arXiv 2306.09310) | procedural nature scenes; asset factory pattern (seeded generator classes) | reference | https://arxiv.org/abs/2306.09310 |

### kitchen — Kitchen
Method: kit (+ generator); Cabinet run kit on a 600 mm module (base, wall, tall, corner) with countertop generator; appliances and tableware as generators.
Signature/hard parts: Run assembly along walls with corners and gaps, sink/hob cut-outs (booleans), work-triangle rules.
Asset overrides: `cookware` generator (Lathe profiles: pot, pan, lid); `tableware` generator (Lathe profiles: plate, bowl, cup, glass; cutlery by sweep).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| Neufert, Architects' Data, 6th ed. (Wiley 2023) | book | copyright book (cite dimensions) | - | 6th ed. 2023 (5th 2019) | room/furniture clearances, kitchens, bathrooms, offices, classrooms, hospitals, churches, sports | reference | https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/architects-39-data-978-1-119-87394-5 |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |
| three-bvh-csg | library | MIT | JS (three.js) | v0.0.19, 2026-11-24 | fast runtime CSG on BufferGeometry (cut-outs, windows) | wrap | https://github.com/gkjohnson/three-bvh-csg |

### bathroom — Bathroom
Method: generator; Toilet, bath, shower tray/enclosure, basin as parametric generators (Infinigen has bathtub/toilet/sink).
Signature/hard parts: Sanitary ceramics need smooth organic forms (subdivision on cage), glass enclosures.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| Neufert, Architects' Data, 6th ed. (Wiley 2023) | book | copyright book (cite dimensions) | - | 6th ed. 2023 (5th 2019) | room/furniture clearances, kitchens, bathrooms, offices, classrooms, hospitals, churches, sports | reference | https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/architects-39-data-978-1-119-87394-5 |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |

### office — Office
Method: generator (+ kit); Desk/chair/storage generators sized from BIFMA/ISO ranges; cubicle panels as kit; IT gear as box+bevel generators.
Signature/hard parts: Office-chair mechanism (gas lift, 5-star base) detail; server rack U-grid (EIA-310).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| ANSI/BIFMA X5.1-2017 (R2022) General-purpose office chairs | spec | paid standard | - | 2017, reaffirmed 2022 | office chair loads/dimensions (95th pct user 275 lb) | reference | https://www.bifma.org/page/standardsoverview |
| ISO 9241-5 / EN 1335 / EN 527 (workstation, chair, desk) | spec | paid standards | - | unverified (not opened) | seat height ranges, desk heights, leg room | reference | https://www.iso.org/standard/16877.html |
| EIA-310 19-inch rack (1U = 44.45 mm) | spec | paid standard | - | unverified (not opened) | server rack width, U-height, hole pattern | reference | https://en.wikipedia.org/wiki/19-inch_rack |
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| NopSCADlib | library | GPL-3.0 (flag) | OpenSCAD | commit 2026-12-10 | 'vitamins': fans, PSUs, displays, PCBs, screws, bearings, extrusions with real dimensions | reference | https://github.com/nophead/NopSCADlib |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### hospitality — Hospitality
Method: generator (+ kit); Booth and bar counters as profile sweeps along a path; register and menu board as small generators.
Signature/hard parts: Upholstered booth backs, counter runs with returns.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Neufert, Architects' Data, 6th ed. (Wiley 2023) | book | copyright book (cite dimensions) | - | 6th ed. 2023 (5th 2019) | room/furniture clearances, kitchens, bathrooms, offices, classrooms, hospitals, churches, sports | reference | https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/architects-39-data-978-1-119-87394-5 |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### retail — Retail
Method: kit (+ generator); Gondola shelving and display cases as kit modules; trolley and clothes rack as wire-frame generators.
Signature/hard parts: Wire mesh (instanced cylinders or alpha) for carts; fridge-display glass.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Neufert, Architects' Data, 6th ed. (Wiley 2023) | book | copyright book (cite dimensions) | - | 6th ed. 2023 (5th 2019) | room/furniture clearances, kitchens, bathrooms, offices, classrooms, hospitals, churches, sports | reference | https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/architects-39-data-978-1-119-87394-5 |
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### classroom — Classroom
Method: generator; School desk/chair and locker generators; globe by revolve + map texture.
Signature/hard parts: Size by age group (child vs adult).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Neufert, Architects' Data, 6th ed. (Wiley 2023) | book | copyright book (cite dimensions) | - | 6th ed. 2023 (5th 2019) | room/furniture clearances, kitchens, bathrooms, offices, classrooms, hospitals, churches, sports | reference | https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/architects-39-data-978-1-119-87394-5 |
| ISO 9241-5 / EN 1335 / EN 527 (workstation, chair, desk) | spec | paid standards | - | unverified (not opened) | seat height ranges, desk heights, leg room | reference | https://www.iso.org/standard/16877.html |
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |

### hospital-interior — Hospital interior
Method: generator (+ one-off); Bed, cart, reception desk as generators; wheelchair as a tube-frame preset of the two-wheeler generator.
Signature/hard parts: Mechanisms (bed tilt) as joints; few open references.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Neufert, Architects' Data, 6th ed. (Wiley 2023) | book | copyright book (cite dimensions) | - | 6th ed. 2023 (5th 2019) | room/furniture clearances, kitchens, bathrooms, offices, classrooms, hospitals, churches, sports | reference | https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/architects-39-data-978-1-119-87394-5 |
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |

### church-interior — Church interior
Method: generator (+ one-off); Pews and choir stalls repeat a profile generator; altar and pulpit are bespoke per era.
Signature/hard parts: Gothic tracery and carving (one-off or normal-mapped) must match the building era set.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Neufert, Architects' Data, 6th ed. (Wiley 2023) | book | copyright book (cite dimensions) | - | 6th ed. 2023 (5th 2019) | room/furniture clearances, kitchens, bathrooms, offices, classrooms, hospitals, churches, sports | reference | https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/architects-39-data-978-1-119-87394-5 |
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| Chippendale, The Gentleman and Cabinet-Maker's Director (1754) | book | public domain (Met record, archive.org scan) | plates | digitised | Georgian/Rococo furniture designs with proportions | reference | https://www.metmuseum.org/art/collection/search/591840 |

### medieval-interior — Medieval interior
Method: one-off (+ generator); Trestle table, chest, weapon rack by simple plank generators; throne, hearth bespoke.
Signature/hard parts: Wood plank variation and iron strapping; tapestry is cloth + public-domain texture.
Asset overrides: `tapestry` simulation+source (Cloth hang + CC0 museum tapestry image).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### scifi-interior — Sci-fi interior
Method: kit (+ one-off); Panel/greeble kit shared with space-station interiors; hero pieces (cryo-pod, captain chair) bespoke.
Signature/hard parts: Emissive panels and screens as shaders; consistent panel grid with the corridor kit.
Asset overrides: `hologram-table` one-off+shader (Table mesh + volumetric hologram shader).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| SpaceshipGenerator (a1studmuffin) | library | MIT | Blender Python | commit 2020-12-23 (stale) | hull by repeated face extrude/scale; greebles, engines, antennas, panel materials | port | https://github.com/a1studmuffin/SpaceshipGenerator |

### lighting — Lighting
Method: generator; Revolve profiles + arm/chain parts generate all lamp types; Infinigen has ceiling/desk/floor lamps.
Signature/hard parts: Shades (fabric, glass) and emissive materials; chandeliers need radial arrays and crystals.
Asset overrides: `candle` generator+shader (Wax lathe + flame shader).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| replicad | library | MIT (wraps opencascade.js: LGPL-2.1) | JS/TS (OCCT WASM) | v1.2.2, 2026-12-09 (npm); repo 2026-12-09 | B-rep fillets, chamfers, lofts, sweeps, revolve, shell; STEP/STL out | wrap | https://github.com/sgenoud/replicad |
| three.js examples/jsm/generators | library | MIT | JS (three.js r187) | dev branch 2026-12-17 | CarGenerator (lofted sedan/SUV/taxi), Bench, Hydrant, Streetlight, Trafficlight, Trashcan, City/Forest/Tree/Terrain generators | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |
| opencascade.js | library | LGPL-2.1 (flag: keep as separate WASM module) | WASM (OCCT 7.x) | npm 1.1.1 2020-09-27; repo last commit 2023-03-27 (stale) | full OpenCascade B-rep kernel | wrap | https://github.com/donalffons/opencascade.js |

### decor — Decor
Method: generator (+ source); Vases/trophies by lathe profiles, books as boxes with spine textures, clocks as generators; statuettes from CC0 scans.
Signature/hard parts: Profile libraries per era (Greek, Ming, modern) for vases.
Asset overrides: `statuette` source (CC0 museum scans).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| Smithsonian Open Access / 3D | dataset | CC0 (not opened this session: unverified) | images, 3D | unverified | aircraft, spacecraft, artefacts (3d.si.edu) | wrap | https://www.si.edu/openaccess |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |

### electronics — Electronics
Method: generator (+ one-off); Box + bevel + screen/port insets covers TVs, radios, consoles; arcade cabinet from side-profile extrusion.
Signature/hard parts: Era styling (1950s radio vs flat TV); real proportions from NopSCADlib vitamins.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| NopSCADlib | library | GPL-3.0 (flag) | OpenSCAD | commit 2026-12-10 | 'vitamins': fans, PSUs, displays, PCBs, screws, bearings, extrusions with real dimensions | reference | https://github.com/nophead/NopSCADlib |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |


## props

### containers — Containers
Method: generator; Crate/box/pallet/container from dimensioned plank and corrugated-panel generators; barrel/amphora/cylinder by lathe profiles.
Signature/hard parts: Exact standard sizes (ISO 668, EUR pallet), corrugation and stave detail at LOD0.
Asset overrides: `sack` simulation (Filled cloth (cloth/pressure sim, baked)); `suitcase` generator (Rounded box + handle/wheels).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| ISO 668 Series 1 freight containers | spec | paid standard | - | unverified (not opened) | 20/40 ft container external dimensions | reference | https://www.iso.org/standard/76912.html |
| EN 13698-1 (EUR pallet) | spec | paid standard | - | unverified (not opened) | 1200x800x144 mm EUR pallet construction | reference | https://en.wikipedia.org/wiki/EUR-pallet |
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |

### tools — Tools
Method: one-off (+ generator); Hand tools are bespoke shapes with a few params (head/handle length); workbench/anvil/toolbox generators.
Signature/hard parts: Realistic proportions per era; rope coil by helical sweep.
Asset overrides: `rope-coil` generator (Helical tube sweep).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |

### food — Food
Method: source (+ generator); Organic food reads best as CC0 scans; dishes and piles are generators/layouts on top.
Signature/hard parts: Scan cleanup/decimation for LODs; produce-pile is a physics-settled scatter.
Asset overrides: `produce-pile` layout+simulation (Rigid-body settle of fruit/veg instances).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |
| Objaverse (Deitke et al., CVPR 2023) | dataset | ODC-By overall; per-object CC licences (filter to CC0/CC-BY) | - | arXiv 2212.08051 (2022) | 800K+ annotated objects incl. furniture, vehicles, props | wrap | https://arxiv.org/abs/2212.08051 |
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### camping — Camping
Method: generator (+ simulation); Tent from pole frame + cloth drape; chairs/coolers generators; sleeping bag and backpack soft bodies.
Signature/hard parts: Cloth bake quality; campfire flame as shader.
Asset overrides: `campfire` one-off+shader (Log arrangement + fire shader); `firewood` layout (Stacked log instances).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |

### music — Music instruments
Method: one-off (+ generator); Instruments are bespoke; drum kit and brass bells generated from lathe profiles.
Signature/hard parts: Exact outlines (guitar body, violin scroll) from museum references; strings as thin curves.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| Smithsonian Open Access / 3D | dataset | CC0 (not opened this session: unverified) | images, 3D | unverified | aircraft, spacecraft, artefacts (3d.si.edu) | wrap | https://www.si.edu/openaccess |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |

### toys — Toys
Method: generator; Simple rounded primitives with presets; toy vehicles reuse vehicle generators with toy proportions.
Signature/hard parts: Plush teddy needs soft sculpt (one-off).
Asset overrides: `teddy-bear` one-off (Plush sculpt).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |

### debris — Debris
Method: simulation (+ layout); Wrecks and scrap come from fracture/deform of other assets; piles are physics-settled scatters.
Signature/hard parts: Deterministic fracture with a seed; interior faces and UVs.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| three-pinata (@dgreenheck/three-pinata) | library | MIT | JS (three.js) | v2.0.1, 2025-11-11; repo 2026-05-12 | Voronoi/plane fracture of meshes with interior faces | wrap | https://github.com/dgreenheck/three-pinata |
| Manifold (manifold-3d) | library | Apache-2.0 | JS/WASM (C++) | v4.0.0, 2026-12-09 (npm) | robust booleans, hull, Minkowski, smooth/refine; already in our stack | wrap | https://github.com/elalish/manifold |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |

### medieval-props — Medieval props
Method: one-off (+ generator); Small bespoke pieces with plank/iron generators (stocks, notice board, hand-cart).
Signature/hard parts: Consistent wood/iron material set with medieval buildings.
Asset overrides: `torch` one-off+shader (Stick + flame shader).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |

### nautical — Nautical
Method: generator (+ one-off); Anchor, wheel, life ring and cannon from profiles/arrays; lobster pot as wire frame.
Signature/hard parts: Era match with ships (age of sail vs modern).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| af Chapman, Architectura Navalis Mercatoria (1768) | book | public domain (1768) | plates | unverified (not opened) | lines plans of 18th-c. merchant ships, frigates, boats | reference | https://en.wikipedia.org/wiki/Fredrik_Henrik_af_Chapman |

### science — Science
Method: generator; Lab glass by lathe profiles; microscope and bench as generators.
Signature/hard parts: Glass/liquid materials and refraction.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| replicad | library | MIT (wraps opencascade.js: LGPL-2.1) | JS/TS (OCCT WASM) | v1.2.2, 2026-12-09 (npm); repo 2026-12-09 | B-rep fillets, chamfers, lofts, sweeps, revolve, shell; STEP/STL out | wrap | https://github.com/sgenoud/replicad |
| Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |
| opencascade.js | library | LGPL-2.1 (flag: keep as separate WASM module) | WASM (OCCT 7.x) | npm 1.1.1 2020-09-27; repo last commit 2023-03-27 (stale) | full OpenCascade B-rep kernel | wrap | https://github.com/donalffons/opencascade.js |

### regalia — Regalia
Method: one-off (+ layout); Crowns and jewellery bespoke from museum references; gold-pile is a physics-settled coin scatter.
Signature/hard parts: Gem cuts and metal materials; coin pile counts vs tri budget.
Asset overrides: `gold-pile` layout+simulation (Settled coin/gem instances).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| Smithsonian Open Access / 3D | dataset | CC0 (not opened this session: unverified) | images, 3D | unverified | aircraft, spacecraft, artefacts (3d.si.edu) | wrap | https://www.si.edu/openaccess |

### safety — Safety
Method: generator; Extinguisher by lathe; signs as plates with ISO 7010 pictograms.
Signature/hard parts: Correct sign shapes and colours.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| ISO 7010 safety signs | spec | paid standard | - | unverified (not opened) | safety sign shapes/colours/pictograms | reference | https://www.iso.org/standard/72424.html |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |

### seasonal — Seasonal
Method: generator; Snowman by stacked spheres, gift-box by box + ribbon sweep, festive decor by small generators.
Signature/hard parts: Ribbon/bow shape.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |

### tabletop — Tabletop
Method: generator; Chess pieces by lathe profiles at FIDE proportions; dice as polyhedra; cards/boards as plates.
Signature/hard parts: Knight piece is a one-off; pip/numbers on dice.
Asset overrides: `chess-piece` generator+one-off (Lathe set; knight bespoke).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| FIDE Handbook: chess equipment regulations | spec | free to read | web | in force 2026-03-01 | piece base 40-50% of height; recommended king 9.5 cm (2016 annex); board square sizes | reference | https://handbook.fide.com/chapter/ChessEquipmentWithoutElectronicComponenets032026 |
| @3d-dice/dice-box | library | MIT | JS (BabylonJS) | v1.1.4, 2024-08-24; repo 2024-10-21 | polyhedral dice (d4-d20) meshes + physics rolling | reference | https://github.com/3d-dice/dice-box |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| replicad | library | MIT (wraps opencascade.js: LGPL-2.1) | JS/TS (OCCT WASM) | v1.2.2, 2026-12-09 (npm); repo 2026-12-09 | B-rep fillets, chamfers, lofts, sweeps, revolve, shell; STEP/STL out | wrap | https://github.com/sgenoud/replicad |


## machines

### oil-gas — Oil and gas
Method: generator; Truss/lattice generator (derrick, flare stack) + linkage generator (pumpjack beam, horsehead).
Signature/hard parts: Lattice members as instanced beams; pumpjack linkage animation.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| BOSL2 (OpenSCAD library) | library | BSD-2-Clause | OpenSCAD | commit 2026-12-16 | gears (involute, rack, worm), threads, hinges, rounding, path_sweep, skin, beziers, joiners | port | https://github.com/BelfrySCAD/BOSL2 |
| JSCAD (@jscad/modeling) | library | MIT | JS | v2.13.0, 2026-02-22 (npm); repo 2026-11-29 | CSG primitives, extrude linear/rotate/along path, hull, expand/offset | port | https://github.com/jscad/OpenJSCAD.org |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### manufacturing — Manufacturing
Method: generator (+ kit, rigged); Conveyor sections as kit; press/furnace/hopper/lathe as box-profile generators; robot arm from URDF-style joint chains.
Signature/hard parts: Belt/roller animation via UV scroll; arm joint limits.
Asset overrides: `robot-arm` rigged+generator (Link/joint chain; real models via URDF).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| urdf-loaders (urdf-loader) | library | Apache-2.0 | JS (three.js) | v0.13.1, 2026-07-08; repo 2026-12-17 | load articulated URDF robots with joints in three.js | wrap | https://github.com/gkjohnson/urdf-loaders |
| robot_descriptions.py | dataset | Apache-2.0 list; each robot model has its own licence (check) | Python index of URDF/MJCF | commit 2026-12-15 | index of 100+ arm/mobile robot models (UR, Franka, KUKA ...) | wrap | https://github.com/robot-descriptions/robot_descriptions.py |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| BOSL2 (OpenSCAD library) | library | BSD-2-Clause | OpenSCAD | commit 2026-12-16 | gears (involute, rack, worm), threads, hinges, rounding, path_sweep, skin, beziers, joiners | port | https://github.com/BelfrySCAD/BOSL2 |
| CadQuery | library | Apache-2.0 | Python (OCCT) | commit 2026-12-08 | code-CAD idioms (workplanes, selectors) to mirror in a TS API | reference | https://github.com/CadQuery/cadquery |
| build123d | library | Apache-2.0 | Python (OCCT) | commit 2026-12-15 | code-CAD with builder contexts; parametric part examples | reference | https://github.com/gumyr/build123d |

### mining-equipment — Mining equipment
Method: generator; Drill rig mast and crusher as frame + box generators.
Signature/hard parts: Few open refs; keep industrial material set.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| BOSL2 (OpenSCAD library) | library | BSD-2-Clause | OpenSCAD | commit 2026-12-16 | gears (involute, rack, worm), threads, hinges, rounding, path_sweep, skin, beziers, joiners | port | https://github.com/BelfrySCAD/BOSL2 |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| CadQuery | library | Apache-2.0 | Python (OCCT) | commit 2026-12-08 | code-CAD idioms (workplanes, selectors) to mirror in a TS API | reference | https://github.com/CadQuery/cadquery |

### water-machines — Water machines
Method: generator; Water wheel, windpump, pump and valve from radial arrays and lathe profiles; Vitruvius Book X gives historic proportions.
Signature/hard parts: Rotating parts pivots for animation.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Vitruvius, Ten Books on Architecture (Morgan tr. 1914), Book X | book | public domain (US), Gutenberg #20239 | text | Gutenberg | catapult/ballista proportions from a calibre module; water wheels, water screw, Ctesibius pump, hoists | port | https://www.gutenberg.org/ebooks/20239 |
| BOSL2 (OpenSCAD library) | library | BSD-2-Clause | OpenSCAD | commit 2026-12-16 | gears (involute, rack, worm), threads, hinges, rounding, path_sweep, skin, beziers, joiners | port | https://github.com/BelfrySCAD/BOSL2 |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |

### steampunk — Steampunk
Method: generator; Involute gear generator (BOSL2 maths) + boiler/cylinder/flywheel generators.
Signature/hard parts: Meshing gears (pitch matching) for animation.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| BOSL2 (OpenSCAD library) | library | BSD-2-Clause | OpenSCAD | commit 2026-12-16 | gears (involute, rack, worm), threads, hinges, rounding, path_sweep, skin, beziers, joiners | port | https://github.com/BelfrySCAD/BOSL2 |
| JSCAD (@jscad/modeling) | library | MIT | JS | v2.13.0, 2026-02-22 (npm); repo 2026-11-29 | CSG primitives, extrude linear/rotate/along path, hull, expand/offset | port | https://github.com/jscad/OpenJSCAD.org |
| replicad | library | MIT (wraps opencascade.js: LGPL-2.1) | JS/TS (OCCT WASM) | v1.2.2, 2026-12-09 (npm); repo 2026-12-09 | B-rep fillets, chamfers, lofts, sweeps, revolve, shell; STEP/STL out | wrap | https://github.com/sgenoud/replicad |
| dotSCAD | library | LGPL-3.0 | OpenSCAD | commit 2022-10-11 (quiet) | sweeps, curves, voronoi, mazes, turtle helpers | reference | https://github.com/JustinSDK/dotSCAD |
| openscad-wasm | tool | GPL-2.0 (flag: do not bundle) | WASM | commit 2026-08-03 | runs OpenSCAD headless in Node/Playwright to evaluate BOSL2 in the sandbox; outputs are ours, do not bundle the tool | wrap | https://github.com/openscad/openscad-wasm |

### scifi-machines — Sci-fi machines
Method: one-off (+ kit, shader); Bespoke hero shapes with greeble kit; energy effects as shaders.
Signature/hard parts: Shield/teleporter effects are shaders, not meshes.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| SpaceshipGenerator (a1studmuffin) | library | MIT | Blender Python | commit 2020-12-23 (stale) | hull by repeated face extrude/scale; greebles, engines, antennas, panel materials | port | https://github.com/a1studmuffin/SpaceshipGenerator |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |


## weapons

### melee — Melee
Method: generator; Blade/guard/grip/pommel generator with Oakeshott-type presets (and other cultures' typologies); axes, maces, spears from head + haft generators.
Signature/hard parts: Blade cross-sections (diamond, lenticular, fuller) and taper; era consistency.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Infiniforge | library | MIT | TS (three.js), glTF out | npm 2.2.1 2023-01-09; repo 2026-04-07 | procedural fantasy swords (blade, guard, handle, pommel params) | port | https://github.com/ShiJbey/Infiniforge |
| Oakeshott, The Sword in the Age of Chivalry (1964); Oakeshott typology | book | copyright book (cite typology only) | - | unverified (not opened) | medieval sword types X-XXII: blade profile, taper, fuller, cross-section | reference | https://en.wikipedia.org/wiki/Oakeshott_typology |
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| Smithsonian Open Access / 3D | dataset | CC0 (not opened this session: unverified) | images, 3D | unverified | aircraft, spacecraft, artefacts (3d.si.edu) | wrap | https://www.si.edu/openaccess |

### ranged — Ranged
Method: generator; Bow limbs as swept tapered profiles (draw state param); crossbow/sling/thrown from small part generators.
Signature/hard parts: Bow string as curve; draw animation.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| Vitruvius, Ten Books on Architecture (Morgan tr. 1914), Book X | book | public domain (US), Gutenberg #20239 | text | Gutenberg | catapult/ballista proportions from a calibre module; water wheels, water screw, Ctesibius pump, hoists | port | https://www.gutenberg.org/ebooks/20239 |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |

### firearms — Firearms
Method: kit (+ one-off); Stylised modular parts (receiver, barrel, stock, magazine, optics) assembled by rules; historic pieces as one-offs from museum refs.
Signature/hard parts: Keep game-stylised; era sets (flintlock to modern).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| Quaternius packs | asset-pack | CC0 per pack page (corrected 2026-12-17: QAL covers only assets released under it) | GLB/FBX | site checked 2026-12-17 | cars, trains, ships, tanks, spaceships, furniture, guns, platformer kits | avoid | https://quaternius.com/license.html |

### scifi-weapons — Sci-fi weapons
Method: kit (+ shader); Same modular part kit with sci-fi parts; energy blade and beams as shaders.
Signature/hard parts: Emissive and glow consistency.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0 per pack page (corrected 2026-12-17: QAL covers only assets released under it) | GLB/FBX | site checked 2026-12-17 | cars, trains, ships, tanks, spaceships, furniture, guns, platformer kits | avoid | https://quaternius.com/license.html |

### magic-items — Magic items
Method: generator (+ shader); Staff/wand by sweep with ornament kit; spellbook box generator; runes as decals; glow shaders.
Signature/hard parts: Ornament variety without bespoke work.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### armour — Armour
Method: source (+ one-off, rigged); Helmets/shields from CC0 museum scans or bespoke; armour sets must be rigged to the character skeleton.
Signature/hard parts: Fitting plates to body rigs; era/culture sets.
Asset overrides: `shield` generator (Outline + dish profile + boss: covers round/kite/heater/pavise).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| Smithsonian Open Access / 3D | dataset | CC0 (not opened this session: unverified) | images, 3D | unverified | aircraft, spacecraft, artefacts (3d.si.edu) | wrap | https://www.si.edu/openaccess |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |

### toy-weapons — Toy weapons
Method: generator; Bright rounded primitives reusing the firearm kit with toy proportions.
Signature/hard parts: Readable silhouettes.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |


## gameplay

### collectibles — Collectibles
Method: generator (+ shader); Simple primitives (coin, gem cuts, star, ring, heart) with bevel; spin/glow via shader.
Signature/hard parts: Gem facet generator; consistent style per game kit.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |

### power-ups — Power-ups
Method: generator; Small primitives with icons/decals; pads as plates with emissive arrows.
Signature/hard parts: Readable icons at small size.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |

### loot — Loot
Method: generator (+ simulation); Chests/crates by plank generators; breakables pre-fractured with seeded Voronoi.
Signature/hard parts: Chest lid hinge; fracture pieces count vs perf.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| three-pinata (@dgreenheck/three-pinata) | library | MIT | JS (three.js) | v2.0.1, 2025-11-11; repo 2026-05-12 | Voronoi/plane fracture of meshes with interior faces | wrap | https://github.com/dgreenheck/three-pinata |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### mechanics — Mechanics
Method: generator (+ kit); Platforms, plates, pads, doors and lifts as parametric primitives snapping to the platformer grid.
Signature/hard parts: Animation hooks (states, pivots) in the generator output.
Asset overrides: `portal` one-off+shader (Frame mesh + portal shader).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| three-bvh-csg | library | MIT | JS (three.js) | v0.0.19, 2026-11-24 | fast runtime CSG on BufferGeometry (cut-outs, windows) | wrap | https://github.com/gkjohnson/three-bvh-csg |
| Polygonjs | tool | repo LICENSE MIT (2019-23) but npm 1.5.98 declares PolyForm Shield (flag) | JS (three.js) node editor | npm 1.5.98, 2025-07-10; repo 2026-08-08 | node-based procedural geometry for three.js | reference | https://github.com/polygonjs/polygonjs |

### hazards — Hazards
Method: generator (+ shader); Spikes, blades, crushers, pendulums as generators with motion params; lava/laser/fire as shaders.
Signature/hard parts: Collision shapes alongside visual meshes.
Asset overrides: `lava-pool` shader (Animated lava surface); `laser-grid` shader (Beam shader between emitters); `fire-jet` shader (Particle/volume flame).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |

### tower-defense — Tower defense
Method: kit; Towers as stacked modules (base, body, weapon) on a tile grid.
Signature/hard parts: Upgrade tiers as module swaps.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |

### markers — Markers
Method: shader (+ generator); Rings and waypoints as decals/shaders; small arrow meshes.
Signature/hard parts: Projected decals on uneven ground.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### rts-objects — RTS objects
Method: generator; Build-site scaffolding by frame generator; rally flag with cloth.
Signature/hard parts: Build progress stages.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### racing-objects — Racing objects
Method: kit (+ generator); Barriers and tyre walls as kit along a track spline; gantry, grandstand, pit as generators.
Signature/hard parts: Placement along track splines.
Asset overrides: `grandstand` generator (Stepped seating rows from a section profile).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| ETRTO Standards Manual 2026 | spec | paid standard (cite dimensions only) | - | 2026 edition | tyre/rim size designations for car, truck, agricultural, motorcycle, bicycle tyres | reference | https://www.etrto.org/publications/available/standards-manual/ |


## sports

### venues — Venues
Method: generator (+ layout); Field/court generators draw line markings exactly from rulebooks; stadium/arena are layouts of stands kit around them.
Signature/hard parts: Exact markings per sport/level; seating bowl sightlines (C-value) for stands.
Asset overrides: `stadium` layout+kit (Pitch + stands bowl + roof); `arena` layout+kit (Court + tiered seating).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| IFAB Laws of the Game 2026/27 | spec | free to read; IFAB copyright | PDF | 2026/27 edition | pitch markings (Law 1), ball (Law 2), goals | reference | https://www.theifab.com/laws |
| FIBA Official Basketball Rules 2026 - Basketball Equipment v1.0 | spec | free to read; FIBA copyright | PDF | valid from 2026-10-01 | court markings, backstop units, rings, balls | reference | https://assets.fiba.basketball/image/upload/documents-corporate-fiba-official-rules-2026-equipment-v1-0.pdf |
| ITF Rules of Tennis 2026 | spec | free to read; ITF copyright | PDF | 2026 edition | court plan (App. IX), net, posts, ball, racket limits | reference | https://www.itftennis.com/media/7221/2026-rules-of-tennis-english.pdf |
| World Athletics Track and Field Facilities Manual (2019 ed. ch.1-3; 2008 ch.4-8) | spec | free to read | PDF | 2019/2008 + 2026 short-track marking plan | 400 m track geometry, lanes, jump/throw areas | reference | https://worldathletics.org/about-iaaf/documents/technical-information |
| Neufert, Architects' Data, 6th ed. (Wiley 2023) | book | copyright book (cite dimensions) | - | 6th ed. 2023 (5th 2019) | room/furniture clearances, kitchens, bathrooms, offices, classrooms, hospitals, churches, sports | reference | https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/architects-39-data-978-1-119-87394-5 |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |

### equipment — Equipment
Method: generator; Balls, bats/rackets, boards and cones from rulebook dimensions; gym equipment as frame generators.
Signature/hard parts: Ball panel patterns (truncated icosahedron etc.) as geometry or texture.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| IFAB Laws of the Game 2026/27 | spec | free to read; IFAB copyright | PDF | 2026/27 edition | pitch markings (Law 1), ball (Law 2), goals | reference | https://www.theifab.com/laws |
| FIBA Official Basketball Rules 2026 - Basketball Equipment v1.0 | spec | free to read; FIBA copyright | PDF | valid from 2026-10-01 | court markings, backstop units, rings, balls | reference | https://assets.fiba.basketball/image/upload/documents-corporate-fiba-official-rules-2026-equipment-v1-0.pdf |
| ITF Rules of Tennis 2026 | spec | free to read; ITF copyright | PDF | 2026 edition | court plan (App. IX), net, posts, ball, racket limits | reference | https://www.itftennis.com/media/7221/2026-rules-of-tennis-english.pdf |
| Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |


## space

### celestial — Celestial bodies
Method: shader (+ generator); Planets/stars/comets as shader spheres (noise terrain, atmosphere, emissive); asteroids and debris as displaced meshes.
Signature/hard parts: Scale and LOD (quadtree for landable planets); crater distributions.
Asset overrides: `asteroid` generator (Noise-displaced icosphere + craters; real shapes from NASA); `space-debris` generator+simulation (Fractured hull pieces).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| threejs-procedural-planets (Greenheck) | library | MIT | JS (three.js) | commit 2025-02-02 | noise-displaced planet sphere + atmosphere shader | port | https://github.com/dgreenheck/threejs-procedural-planets |
| PlanetTech | library | Apache-2.0 | JS (three.js) | commit 2026-01-19 | quadtree-LOD cube-sphere planets | reference | https://github.com/InterstellarJS/PlanetTech |
| Solar System Scope textures | asset-pack | CC BY 4.0 (attribution) | JPG | page checked 2026-12-17 | planet/moon/sun albedo maps from NASA data | wrap | https://www.solarsystemscope.com/textures/ |
| NASA 3D Resources | asset-pack | NASA: 'free and without copyright'; NASA media guidelines (no logos/endorsement) | GLB/OBJ/STL | repo commit 2025-06-03 | spacecraft, rovers, ISS modules, asteroids, planetary surfaces | wrap | https://github.com/nasa/NASA-3D-Resources |
| spacekit.js | library | MIT | JS (three.js) | npm 0.1.1 2023-11; repo 2026-10-11 | orbits, asteroids, planets visualisation from ephemerides | reference | https://github.com/typpo/spacekit |
| Lagrange planet builder | tool | custom 'I'm So Tired' no-resale licence (flag) | Vue + three.js | commit 2026-10-14 | fBm planets with rings/clouds, glTF export | avoid | https://github.com/EepyBerry/lagrange |

### space-structures — Space structures
Method: kit (+ generator); Station modules (cylinders, nodes, trusses, panels) as a kit; gates and shipyards are generators assembling the kit.
Signature/hard parts: Truss instancing; docking port alignment.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| NASA 3D Resources | asset-pack | NASA: 'free and without copyright'; NASA media guidelines (no logos/endorsement) | GLB/OBJ/STL | repo commit 2025-06-03 | spacecraft, rovers, ISS modules, asteroids, planetary surfaces | wrap | https://github.com/nasa/NASA-3D-Resources |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| SpaceshipGenerator (a1studmuffin) | library | MIT | Blender Python | commit 2020-12-23 (stale) | hull by repeated face extrude/scale; greebles, engines, antennas, panel materials | port | https://github.com/a1studmuffin/SpaceshipGenerator |

### planetary — Planetary
Method: kit (+ one-off); Base modules, pads and dishes as kit pieces; flag and comm dish small generators.
Signature/hard parts: Regolith ground blending; NASA references for realism.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| NASA 3D Resources | asset-pack | NASA: 'free and without copyright'; NASA media guidelines (no logos/endorsement) | GLB/OBJ/STL | repo commit 2025-06-03 | spacecraft, rovers, ISS modules, asteroids, planetary surfaces | wrap | https://github.com/nasa/NASA-3D-Resources |
| Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |


## New scene-scale assets

Scene group in the merged inventory: `furnished-places`. `uses` lists prp tree ids; bld's `parking-lot`, `warehouse` (exteriors) are reused by id there, so the interiors here have distinct ids.

- `furnished-living-room` — Furnished living room — layout — infinigen-indoors-2024, merrell-2011, yu-2011, procthor, holodeck, 3d-front. Room shell + furniture placed by guideline costs (circulation, conversation groups, TV sightline, wall alignment) then decor scatter on surfaces. Uses: living-room, lighting, decor, electronics. Variants: modern, victorian, mid-century, japanese, student-flat.
- `furnished-bedroom` — Furnished bedroom — layout — infinigen-indoors-2024, merrell-2011, atiss, diffuscene. Bed against wall, nightstands paired, wardrobe access clearance; small-object scatter on dresser and shelves. Uses: bedroom, lighting, decor. Variants: master, child, hotel, dormitory.
- `fitted-kitchen` — Fitted kitchen — layout + kit — infinigen-indoors-2024, neufert, yu-2011. Cabinet run solver along walls (galley/L/U/island) on a 600 mm module, appliance slots, work triangle, then cookware/tableware scatter. Uses: kitchen, lighting. Variants: galley, l-shape, u-shape, island, medieval-kitchen.
- `fitted-bathroom` — Fitted bathroom — layout — infinigen-indoors-2024, neufert. Fixtures placed by plumbing wall and clearances (Neufert), then towels and toiletries. Uses: bathroom. Variants: family, en-suite, public-restroom.
- `open-plan-office-floor` — Open-plan office floor — layout + kit — neufert, bifma-x5-1, procthor, holodeck, layoutgpt. Floor plate split into zones (desks, meeting, cores), desk clusters on a grid, cubicle kit, server room. Uses: office, lighting, electronics. Variants: open-plan, cubicle-farm, meeting-suite, server-room.
- `furnished-classroom` — Furnished classroom — layout — neufert, procthor. Desk rows or groups facing the board, teacher desk, lockers along the corridor wall. Uses: classroom, office. Variants: primary, secondary, lecture-hall, lab.
- `restaurant-dining-room` — Restaurant dining room — layout — neufert, holodeck. Tables on a service grid with aisle widths, booth runs along walls, bar counter and kitchen pass. Uses: hospitality, kitchen, lighting. Variants: diner, cafe, fine-dining, tavern, fast-food.
- `retail-store-floor` — Retail store floor — layout + kit — neufert, layoutgpt, blueprint3d. Gondola aisles, perimeter fridges, checkout bank by the door; product scatter on shelves. Uses: retail, food. Variants: supermarket, convenience-store, boutique, market-stall-hall.
- `warehouse-interior` — Warehouse interior — layout + kit — infinigen, en-13698, iso-668. Pallet racking rows with aisle widths for forklifts, pallets/crates fill by occupancy, loading docks. Uses: containers, construction-vehicles. Variants: racked, bulk-floor, cold-store, fulfilment.
- `factory-floor` — Factory floor — layout + kit — robot-descriptions, kenney, cadquery. Production line along conveyor kit, machine cells with robot arms, walkways marked. Uses: manufacturing, containers. Variants: assembly-line, machine-shop, foundry.
- `hospital-ward` — Hospital ward — layout — neufert. Bed bays with curtain tracks and clearances, nurse station, carts. Uses: hospital-interior. Variants: ward, er-bay, operating-room.
- `church-nave-furnished` — Furnished church nave — layout — neufert, met-open-access. Pews in rows on an aisle axis, choir stalls, altar and pulpit by era. Uses: church-interior, lighting. Variants: gothic, baroque, modern-chapel.
- `medieval-great-hall` — Medieval great hall — layout — met-open-access, kaykit. Trestle tables in rows, high table with throne, hearth, tapestries and weapon racks on walls. Uses: medieval-interior, lighting, weapons. Variants: feast, throne-room, tavern.
- `spaceship-interior-deck` — Spaceship interior deck — layout + kit — wfc-mxgmn, wfc-js, kenney, kaykit. Corridor/room kit pieces assembled by WFC or graph grammar into a deck, then consoles, pods and crates placed. Uses: scifi-interior, containers. Variants: bridge, corridor-run, cargo-bay, med-bay, engine-room, crew-quarters.
- `filled-parking-lot` — Filled parking lot — layout — threejs-generators, uci-automobile. Car generator instances placed on the bld parking-lot bays with occupancy, type mix and colour distribution. Uses: cars, trucks. Variants: supermarket, multi-storey-deck, dealership, truck-stop.
- `container-terminal-yard` — Container terminal yard — layout — iso-668. Container stacks on ISO footprints with crane lanes, trucks queued. Uses: containers, construction-vehicles, trucks. Variants: port, rail-intermodal.
- `rail-yard-scene` — Rail yard — layout — kenney. Track kit fan with locomotives and wagons parked by type. Uses: rail-vehicles. Variants: freight, passenger-depot, mine-rail.
- `airfield-apron` — Airfield apron — layout — openvsp, kenney. Stands with aircraft, tugs and service vehicles; taxi markings. Uses: aircraft, service-vehicles. Variants: regional, international, airstrip, airbase.
- `marina` — Marina — layout — shipd, kenney. Pontoon kit with boats sized to berths. Uses: watercraft. Variants: leisure, fishing-harbour, age-of-sail-port.
- `junkyard` — Junkyard — layout + simulation — three-pinata, manifold-3d. Wrecked cars and scrap piles settled by physics, crushed stacks. Uses: debris, cars. Variants: scrapyard, tyre-dump.
- `battlefield-wreckage` — Battlefield wreckage — layout + simulation — three-pinata, met-open-access. Destroyed military vehicles, craters and debris by era. Uses: military-vehicles, debris. Variants: ww1, ww2, modern, sci-fi.
- `siege-camp` — Siege camp — layout — vitruvius, met-open-access. Siege engines, tents, carts and weapon racks around a besieged wall. Uses: historic-vehicles, medieval-props, weapons, camping. Variants: roman, medieval.
- `campsite` — Campsite — layout — kenney. Tents, fire ring, chairs and gear scattered with spacing rules. Uses: camping, food. Variants: scout, festival, expedition.
- `racing-circuit-dressing` — Racing circuit dressing — layout + kit — kenney. Barriers, tyre walls, gantry, grandstands and pits placed along a track spline. Uses: racing-objects, cars. Variants: street-circuit, oval, kart-track, rally-stage.
- `multi-sport-complex` — Multi-sport complex — layout — wa-facilities, ifab-laws, fiba-equipment, itf-rules. Courts, pitch and track laid out to rulebook dimensions with run-off, stands and lighting. Uses: venues, equipment. Variants: school, club, olympic-park.
- `asteroid-field` — Asteroid field — layout — threejs-procedural-planets, nasa-3d-resources. Asteroid instances by size power law in a belt or cluster, debris sprinkled. Uses: celestial. Variants: belt, debris-ring, mining-claim.
- `star-system` — Star system — layout + shader — spacekit, solar-system-scope, planettech. Star + planets + moons on orbits from parameters or ephemerides. Uses: celestial, space-structures. Variants: solar-system, fictional.
- `lunar-colony` — Lunar colony — layout + kit — nasa-3d-resources, kenney. Base modules, pads, rovers and dishes on regolith with paths. Uses: planetary, space-vehicles. Variants: moon, mars, asteroid-outpost.
- `platformer-level` — Platformer level — layout + kit — wfc-js, kenney, kaykit. Gameplay pieces assembled by WFC/grammar on a jump-distance graph. Uses: mechanics, hazards, collectibles, power-ups. Variants: grass, castle, factory, space.
- `tower-defense-map` — Tower-defense map — layout + kit — wfc-js, kenney. Path tiles, tower slots and gates generated on a grid. Uses: tower-defense, markers. Variants: grassland, desert, snow.
- `dungeon-loot-room` — Dungeon loot room — layout — kaykit, partnet. Chests, breakables and traps placed in a room by gameplay rules. Uses: loot, hazards, regalia. Variants: treasury, trap-room, armoury.
- `oil-field` — Oil field — layout — bosl2. Pumpjacks on a well grid with pipes, tanks and a flare stack. Uses: oil-gas, trucks. Variants: onshore, desert.
- `farmyard-machinery` — Farmyard with machinery — layout — etrto. Tractors, implements and trailers parked around barns. Uses: farm-vehicles, tools. Variants: modern, 1950s.
- `home-floorplan` — Furnished house floor — layout — procthor, react-planner, blueprint3d, abo. Floor plan from room program, then each room furnished with its room scene. Uses: living-room, bedroom, kitchen, bathroom. Variants: apartment, bungalow, townhouse.

## Eras and cultures

Consistent style sets for weapons, vehicles, ships and furniture. An Age of Empires-style civilisation = one era row + a culture's weapon typology + ship type + siege set + building set (bld). Museum CC0 collections (The Met Arms and Armor, Smithsonian) give measured exemplars per culture; Oakeshott gives the European sword typology; Vitruvius gives Roman siege engines; Chapman gives 18th-c. ships; Chippendale gives Georgian furniture.

| id | Era | Region | Period | What makes it recognisable | Refs |
|---|---|---|---|---|---|
| `bronze-age-mediterranean` | Bronze Age Mediterranean | Eastern Mediterranean, Egypt | c. 3300-1200 BCE | Bronze leaf blades, khopesh, chariots with spoked wheels, wicker/hide shields. | met-open-access |
| `classical-rome` | Classical Rome | Mediterranean | c. 500 BCE-476 CE | Gladius, scutum, pilum; Vitruvian ballistae and onagers sized by calibre; amphorae; triremes. | vitruvius, met-open-access |
| `viking-age` | Viking Age | Scandinavia, North Atlantic | 793-1066 | Clinker longships, bearded axes, round shields with boss, Oakeshott type X swords. | oakeshott, met-open-access |
| `high-medieval-europe` | High medieval Europe | Western Europe | c. 1000-1350 | Cruciform swords (Oakeshott X-XIV), kite then heater shields, mail, trebuchets, trestle halls. | oakeshott, met-open-access, kaykit |
| `late-medieval-europe` | Late medieval Europe | Western Europe | c. 1350-1500 | Plate armour, longswords (XV-XVIII), crossbows, early cannon. | oakeshott, met-open-access |
| `feudal-japan` | Feudal Japan | Japan | c. 1185-1868 | Katana/tachi, yari, yumi, lamellar o-yoroi; low furniture, shoji screens. | met-open-access, smithsonian-open-access |
| `ming-qing-china` | Ming-Qing China | China | 1368-1912 | Junks with battened sails, jian/dao, Ming hardwood furniture with clean profiles. | met-open-access, smithsonian-open-access |
| `age-of-sail` | Age of sail | Atlantic world | c. 1570-1860 | Ship-rigged hulls from lines plans, carronades/cannon, flintlocks, nautical props. | chapman-1768, met-open-access |
| `georgian-rococo` | Georgian and Rococo furniture | Britain, Europe | c. 1714-1837 | Cabriole legs, ball-and-claw feet, carved splats; pattern books give proportions. | chippendale-1754, met-open-access |
| `industrial-steam` | Industrial steam age | Global | c. 1800-1910 | Steam locomotives, paddle steamers, beam engines, gears and rivets; Victorian interiors. | smithsonian-open-access, bosl2 |
| `world-wars` | World wars | Global | 1914-1945 | Biplanes to monoplanes, riveted tanks, trucks; field gear. | smithsonian-open-access, openvsp |
| `mid-century-modern` | Mid-century modern | USA, Europe | c. 1945-1970 | Tapered legs, molded plywood, chrome cars with fins, valve radios. | met-open-access, uci-automobile |
| `contemporary` | Contemporary | Global | 1990-now | Ergonomic office furniture, modern car proportions, flat electronics. | neufert, bifma-x5-1, etrto |
| `space-age` | Space age and near future | Global | 1957- | Real launchers, capsules, rovers and stations as the base for sci-fi. | nasa-3d-resources, spaceship-generator |
| `stylised-low-poly` | Stylised low-poly (any era) | - | - | Chunky bevels, flat colours, toy proportions: the house style of CC0 kits. | kenney, kaykit |

## All references

| id | Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|---|
| `3d-front` | 3D-FRONT / 3D-FUTURE (Fu et al., ICCV 2021) | dataset | Tianchi use agreement: revocable, no sublicence (flag) | - | arXiv 2011.09127 | 18K furnished rooms + 16K furniture models; layout statistics | reference | https://arxiv.org/abs/2011.09127 |
| `abo` | Amazon Berkeley Objects (Collins et al., CVPR 2022) | dataset | CC BY-NC 4.0 (flag: non-commercial) | - | arXiv 2110.06199 | real product furniture/home meshes with dimensions | reference | https://amazon-berkeley-objects.s3.amazonaws.com/index.html |
| `atiss` | ATISS (Paschalidou et al., NeurIPS 2021) | paper | NVIDIA Source Code License: non-commercial (flag) | Python | repo commit 2022-11-22 | autoregressive transformer furniture layout | reference | https://github.com/nv-tlabs/ATISS |
| `bifma-x5-1` | ANSI/BIFMA X5.1-2017 (R2022) General-purpose office chairs | spec | paid standard | - | 2017, reaffirmed 2022 | office chair loads/dimensions (95th pct user 275 lb) | reference | https://www.bifma.org/page/standardsoverview |
| `blueprint3d` | Blueprint3D | library | MIT | JS (three.js) | commit 2016-07-10 (stale) | floor planner: walls, rooms, item placement | reference | https://github.com/furnishup/blueprint3d |
| `bosl2` | BOSL2 (OpenSCAD library) | library | BSD-2-Clause | OpenSCAD | commit 2026-12-16 | gears (involute, rack, worm), threads, hinges, rounding, path_sweep, skin, beziers, joiners | port | https://github.com/BelfrySCAD/BOSL2 |
| `build123d` | build123d | library | Apache-2.0 | Python (OCCT) | commit 2026-12-15 | code-CAD with builder contexts; parametric part examples | reference | https://github.com/gumyr/build123d |
| `cadquery` | CadQuery | library | Apache-2.0 | Python (OCCT) | commit 2026-12-08 | code-CAD idioms (workplanes, selectors) to mirror in a TS API | reference | https://github.com/CadQuery/cadquery |
| `chapman-1768` | af Chapman, Architectura Navalis Mercatoria (1768) | book | public domain (1768) | plates | unverified (not opened) | lines plans of 18th-c. merchant ships, frigates, boats | reference | https://en.wikipedia.org/wiki/Fredrik_Henrik_af_Chapman |
| `chippendale-1754` | Chippendale, The Gentleman and Cabinet-Maker's Director (1754) | book | public domain (Met record, archive.org scan) | plates | digitised | Georgian/Rococo furniture designs with proportions | reference | https://www.metmuseum.org/art/collection/search/591840 |
| `dice-box` | @3d-dice/dice-box | library | MIT | JS (BabylonJS) | v1.1.4, 2024-08-24; repo 2024-10-21 | polyhedral dice (d4-d20) meshes + physics rolling | reference | https://github.com/3d-dice/dice-box |
| `diffuscene` | DiffuScene (Tang et al., CVPR 2024) | paper | Sony licence: non-commercial (flag) | Python | repo commit 2025-04-02 | diffusion-based indoor scene synthesis | reference | https://github.com/tangjiapeng/DiffuScene |
| `dotscad` | dotSCAD | library | LGPL-3.0 | OpenSCAD | commit 2022-10-11 (quiet) | sweeps, curves, voronoi, mazes, turtle helpers | reference | https://github.com/JustinSDK/dotSCAD |
| `drivaernet` | DrivAerNet++ (Elrefaie et al., NeurIPS 2024 D&B) | dataset | data CC BY-NC 4.0 (flag); code MIT | Python | arXiv 2406.09624 | 8K parametric car bodies (fastback/notchback/estate) with morph params | reference | https://github.com/Mohamedelrefaie/DrivAerNet |
| `eia-310` | EIA-310 19-inch rack (1U = 44.45 mm) | spec | paid standard | - | unverified (not opened) | server rack width, U-height, hole pattern | reference | https://en.wikipedia.org/wiki/19-inch_rack |
| `en-13698` | EN 13698-1 (EUR pallet) | spec | paid standard | - | unverified (not opened) | 1200x800x144 mm EUR pallet construction | reference | https://en.wikipedia.org/wiki/EUR-pallet |
| `etrto` | ETRTO Standards Manual 2026 | spec | paid standard (cite dimensions only) | - | 2026 edition | tyre/rim size designations for car, truck, agricultural, motorcycle, bicycle tyres | reference | https://www.etrto.org/publications/available/standards-manual/ |
| `eu-96-53` | Council Directive 96/53/EC (max. vehicle dimensions in the EU) | spec | EU law, free | - | unverified (not opened) | max length/width/height for trucks, buses, articulated vehicles | reference | https://eur-lex.europa.eu/eli/dir/1996/53/oj |
| `fiba-equipment` | FIBA Official Basketball Rules 2026 - Basketball Equipment v1.0 | spec | free to read; FIBA copyright | PDF | valid from 2026-10-01 | court markings, backstop units, rings, balls | reference | https://assets.fiba.basketball/image/upload/documents-corporate-fiba-official-rules-2026-equipment-v1-0.pdf |
| `fide-equipment` | FIDE Handbook: chess equipment regulations | spec | free to read | web | in force 2026-03-01 | piece base 40-50% of height; recommended king 9.5 cm (2016 annex); board square sizes | reference | https://handbook.fide.com/chapter/ChessEquipmentWithoutElectronicComponenets032026 |
| `holodeck` | Holodeck (Yang et al., CVPR 2024) | library | Apache-2.0 (code); assets from Objaverse (per-asset licences) | Python | repo commit 2024-08-26 | LLM-written spatial constraints solved into room layouts | reference | https://github.com/allenai/Holodeck |
| `ifab-laws` | IFAB Laws of the Game 2026/27 | spec | free to read; IFAB copyright | PDF | 2026/27 edition | pitch markings (Law 1), ball (Law 2), goals | reference | https://www.theifab.com/laws |
| `infiniforge` | Infiniforge | library | MIT | TS (three.js), glTF out | npm 2.2.1 2023-01-09; repo 2026-04-07 | procedural fantasy swords (blade, guard, handle, pommel params) | port | https://github.com/ShiJbey/Infiniforge |
| `infinigen` | Infinigen (incl. Indoors, 2.0 preview) | library | BSD-3-Clause | Python + Blender (bpy 4.2) geometry nodes | v2.0.0a4 preview; commit 2026-12-09 | indoor factories: sofa, chair, office/bar chair, bed, tables, shelves, kitchen cabinet/space, countertop, appliances (fridge, dishwasher, microwave, oven, toaster, TV), bathtub, toilet, sink, tableware, lamps, rug, wall art, books, vase, windows, doors, stairs, pallet rack | port | https://github.com/princeton-vl/infinigen |
| `infinigen-2023` | Raistrick et al., Infinite Photorealistic Worlds using Procedural Generation, CVPR 2023 | paper | paper; code BSD-3 | - | 2023 (arXiv 2306.09310) | procedural nature scenes; asset factory pattern (seeded generator classes) | reference | https://arxiv.org/abs/2306.09310 |
| `infinigen-indoors-2024` | Raistrick et al., Infinigen Indoors: Photorealistic Indoor Scenes using Procedural Generation, CVPR 2024 | paper | paper; code BSD-3 | - | 2024 (arXiv 2406.11824) | constraint language + solver for furnishing rooms; indoor asset factories | port | https://arxiv.org/abs/2406.11824 |
| `iso-668` | ISO 668 Series 1 freight containers | spec | paid standard | - | unverified (not opened) | 20/40 ft container external dimensions | reference | https://www.iso.org/standard/76912.html |
| `iso-7010` | ISO 7010 safety signs | spec | paid standard | - | unverified (not opened) | safety sign shapes/colours/pictograms | reference | https://www.iso.org/standard/72424.html |
| `iso-9241-5` | ISO 9241-5 / EN 1335 / EN 527 (workstation, chair, desk) | spec | paid standards | - | unverified (not opened) | seat height ranges, desk heights, leg room | reference | https://www.iso.org/standard/16877.html |
| `itf-rules` | ITF Rules of Tennis 2026 | spec | free to read; ITF copyright | PDF | 2026 edition | court plan (App. IX), net, posts, ball, racket limits | reference | https://www.itftennis.com/media/7221/2026-rules-of-tennis-english.pdf |
| `jscad` | JSCAD (@jscad/modeling) | library | MIT | JS | v2.13.0, 2026-02-22 (npm); repo 2026-11-29 | CSG primitives, extrude linear/rotate/along path, hull, expand/offset | port | https://github.com/jscad/OpenJSCAD.org |
| `kaykit` | KayKit (Kay Lousberg) | asset-pack | CC0 | GLB/FBX | itch.io checked 2026-12-17 | Furniture, Restaurant, Space Base, City Builder, Board Game, Fantasy Weapons, RPG Tools, Platformer, Prototype, Dungeon, Holiday, Medieval Hexagon bits | wrap | https://kaylousberg.itch.io/ |
| `kenney` | Kenney 3D kits | asset-pack | CC0 | GLB/FBX/OBJ | site checked 2026-12-17 | Car, Toy Car, Racing, Train, Watercraft, Pirate, Space, Space Station, Modular Space, Furniture, Food, Survival, Factory, Tower Defense, Minigolf, Platformer, Prototype, Blaster, Holiday, Castle, Retro Fantasy, Mini Arcade/Shop/Arena kits | wrap | https://kenney.nl/assets/category:3D |
| `lagrange` | Lagrange planet builder | tool | custom 'I'm So Tired' no-resale licence (flag) | Vue + three.js | commit 2026-10-14 | fBm planets with rings/clouds, glTF export | avoid | https://github.com/EepyBerry/lagrange |
| `layoutgpt` | LayoutGPT (Feng et al., NeurIPS 2023) | paper | MIT (code) | Python | repo commit 2024-04-09 | LLM writes CSS-like layouts for rooms | reference | https://github.com/weixi-feng/LayoutGPT |
| `manifold-3d` | Manifold (manifold-3d) | library | Apache-2.0 | JS/WASM (C++) | v4.0.0, 2026-12-09 (npm) | robust booleans, hull, Minkowski, smooth/refine; already in our stack | wrap | https://github.com/elalish/manifold |
| `merrell-2011` | Merrell, Schkufza, Li, Agrawala, Koltun: Interactive Furniture Layout Using Interior Design Guidelines, SIGGRAPH 2011 (ToG 30:4) | paper | paper (no code) | - | 2011 (DOI checked via Crossref) | design-guideline cost terms (circulation, conversation, alignment) + MCMC | port | https://doi.org/10.1145/1964921.1964982 |
| `met-open-access` | The Met Open Access (incl. 3D models) | dataset | CC0 | images, data, GLB | 100+ 3D models announced 2026-02-26; 492K+ CC0 images | arms & armor, furniture, instruments, regalia with measured dimensions | wrap | https://www.metmuseum.org/hubs/open-access |
| `naca-airfoils` | NACA 4-digit airfoils: Jacobs, Ward, Pinkerton, The characteristics of 78 related airfoil sections, NACA Report 460 (1933) | spec | US public domain | formula | 1933 (NTRS record checked) | closed-form thickness and camber lines for wing sections | port | https://ntrs.nasa.gov/citations/19930091108 |
| `nasa-3d-resources` | NASA 3D Resources | asset-pack | NASA: 'free and without copyright'; NASA media guidelines (no logos/endorsement) | GLB/OBJ/STL | repo commit 2025-06-03 | spacecraft, rovers, ISS modules, asteroids, planetary surfaces | wrap | https://github.com/nasa/NASA-3D-Resources |
| `neufert` | Neufert, Architects' Data, 6th ed. (Wiley 2023) | book | copyright book (cite dimensions) | - | 6th ed. 2023 (5th 2019) | room/furniture clearances, kitchens, bathrooms, offices, classrooms, hospitals, churches, sports | reference | https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/architects-39-data-978-1-119-87394-5 |
| `nopscadlib` | NopSCADlib | library | GPL-3.0 (flag) | OpenSCAD | commit 2026-12-10 | 'vitamins': fans, PSUs, displays, PCBs, screws, bearings, extrusions with real dimensions | reference | https://github.com/nophead/NopSCADlib |
| `oakeshott` | Oakeshott, The Sword in the Age of Chivalry (1964); Oakeshott typology | book | copyright book (cite typology only) | - | unverified (not opened) | medieval sword types X-XXII: blade profile, taper, fuller, cross-section | reference | https://en.wikipedia.org/wiki/Oakeshott_typology |
| `objaverse` | Objaverse (Deitke et al., CVPR 2023) | dataset | ODC-By overall; per-object CC licences (filter to CC0/CC-BY) | - | arXiv 2212.08051 (2022) | 800K+ annotated objects incl. furniture, vehicles, props | wrap | https://arxiv.org/abs/2212.08051 |
| `opencascade-js` | opencascade.js | library | LGPL-2.1 (flag: keep as separate WASM module) | WASM (OCCT 7.x) | npm 1.1.1 2020-09-27; repo last commit 2023-03-27 (stale) | full OpenCascade B-rep kernel | wrap | https://github.com/donalffons/opencascade.js |
| `openrocket` | OpenRocket | tool | GPL-3.0 (flag: do not bundle) | Java | commit 2026-12-04 | nose-cone shape equations (ogive, Von Karman, parabolic), fins, component database | reference | https://github.com/openrocket/openrocket |
| `openscad-wasm` | openscad-wasm | tool | GPL-2.0 (flag: do not bundle) | WASM | commit 2026-08-03 | runs OpenSCAD headless in Node/Playwright to evaluate BOSL2 in the sandbox; outputs are ours, do not bundle the tool | wrap | https://github.com/openscad/openscad-wasm |
| `openvsp` | OpenVSP (NASA) | tool | NOSA 1.3 (flag: not GPL-compatible; run as tool, do not bundle) | C++ with Python API | commit 2026-11-23 | parametric aircraft: wings, fuselage, nacelles, rotors, airfoils; 'Airshow' model gallery | reference | https://github.com/OpenVSP/OpenVSP |
| `panero-zelnik` | Panero & Zelnik, Human Dimension and Interior Space (1979) | book | copyright book | - | unverified (not opened) | anthropometric tables for seating, tables, beds, counters | reference | https://openlibrary.org/search?q=Human+Dimension+and+Interior+Space |
| `partnet` | PartNet (Mo et al., CVPR 2019) | dataset | ShapeNet-derived research terms (unverified; treat non-commercial) | - | arXiv 1812.02713 | fine-grained part hierarchies of furniture and objects | reference | https://arxiv.org/abs/1812.02713 |
| `planettech` | PlanetTech | library | Apache-2.0 | JS (three.js) | commit 2026-01-19 | quadtree-LOD cube-sphere planets | reference | https://github.com/InterstellarJS/PlanetTech |
| `polygonjs` | Polygonjs | tool | repo LICENSE MIT (2019-23) but npm 1.5.98 declares PolyForm Shield (flag) | JS (three.js) node editor | npm 1.5.98, 2025-07-10; repo 2026-08-08 | node-based procedural geometry for three.js | reference | https://github.com/polygonjs/polygonjs |
| `polyhaven` | Poly Haven models | asset-pack | CC0 | glTF/blend | site checked 2026-12-17 | scanned/modelled furniture, props, food, tools | wrap | https://polyhaven.com/models |
| `procthor` | ProcTHOR (Deitke et al., NeurIPS 2022) | library | Apache-2.0 (code) | Python (AI2-THOR/Unity) | repo commit 2022-12-14 (stale) | house floor plans from room specs + rule-based object placement | port | https://github.com/allenai/procthor |
| `quaternius` | Quaternius packs | asset-pack | CC0 per pack page (corrected 2026-12-17: QAL covers only assets released under it) | GLB/FBX | site checked 2026-12-17 | cars, trains, ships, tanks, spaceships, furniture, guns, platformer kits | avoid | https://quaternius.com/license.html |
| `react-planner` | react-planner | library | MIT | JS (React + three.js) | commit 2019-11-04 (stale) | floor plan editor with catalog of parametric items (doors, windows, furniture) | reference | https://github.com/cvdlab/react-planner |
| `replicad` | replicad | library | MIT (wraps opencascade.js: LGPL-2.1) | JS/TS (OCCT WASM) | v1.2.2, 2026-12-09 (npm); repo 2026-12-09 | B-rep fillets, chamfers, lofts, sweeps, revolve, shell; STEP/STL out | wrap | https://github.com/sgenoud/replicad |
| `robot-descriptions` | robot_descriptions.py | dataset | Apache-2.0 list; each robot model has its own licence (check) | Python index of URDF/MJCF | commit 2026-12-15 | index of 100+ arm/mobile robot models (UR, Franka, KUKA ...) | wrap | https://github.com/robot-descriptions/robot_descriptions.py |
| `shapeassembly` | ShapeAssembly (Jones et al., SIGGRAPH Asia 2020) | paper | Brown Univ. licence: no commercial use (flag) | Python | repo commit 2023-05-05; arXiv 2009.08026 | furniture as cuboid-assembly programs (chairs, tables, storage) | reference | https://github.com/rkjones4/ShapeAssembly |
| `shipd` | Ship-D hull dataset (Bagazinski & Ahmed 2023) | dataset | CC0-1.0 (Harvard Dataverse) | Python + meshes | Dataverse v1 2024-07-12; repo 2025-01-29; arXiv 2305.08279 | 30K hulls from a 45-parameter hull parameterisation (bow, stern, bulb, midship) | port | https://github.com/noahbagz/ShipD |
| `shipd-2023` | Bagazinski & Ahmed, Ship-D: Ship Hull Dataset for Design Optimization using ML, 2023 | paper | paper | - | arXiv 2305.08279 | the 45-parameter hull definition behind Ship-D | port | https://arxiv.org/abs/2305.08279 |
| `smithsonian-open-access` | Smithsonian Open Access / 3D | dataset | CC0 (not opened this session: unverified) | images, 3D | unverified | aircraft, spacecraft, artefacts (3d.si.edu) | wrap | https://www.si.edu/openaccess |
| `solar-system-scope` | Solar System Scope textures | asset-pack | CC BY 4.0 (attribution) | JPG | page checked 2026-12-17 | planet/moon/sun albedo maps from NASA data | wrap | https://www.solarsystemscope.com/textures/ |
| `spacekit` | spacekit.js | library | MIT | JS (three.js) | npm 0.1.1 2023-11; repo 2026-10-11 | orbits, asteroids, planets visualisation from ephemerides | reference | https://github.com/typpo/spacekit |
| `spaceship-generator` | SpaceshipGenerator (a1studmuffin) | library | MIT | Blender Python | commit 2020-12-23 (stale) | hull by repeated face extrude/scale; greebles, engines, antennas, panel materials | port | https://github.com/a1studmuffin/SpaceshipGenerator |
| `spaceship-generator-ldo` | blender_spaceship_generator (ldo fork) | library | MIT | Blender 2.8+ Python | commit 2022-10-17 | updated port of the same algorithm | reference | https://github.com/ldo/blender_spaceship_generator |
| `starshipwright` | starshipwright | library | MIT | JS | npm 1.1.2 2020-12-22; repo 2024-11-15 | 2D top-down ship sprites only (silhouettes) | reference | https://github.com/joseprio/starshipwright |
| `three-bvh-csg` | three-bvh-csg | library | MIT | JS (three.js) | v0.0.19, 2026-11-24 | fast runtime CSG on BufferGeometry (cut-outs, windows) | wrap | https://github.com/gkjohnson/three-bvh-csg |
| `three-pinata` | three-pinata (@dgreenheck/three-pinata) | library | MIT | JS (three.js) | v2.0.1, 2025-11-11; repo 2026-05-12 | Voronoi/plane fracture of meshes with interior faces | wrap | https://github.com/dgreenheck/three-pinata |
| `threejs-generators` | three.js examples/jsm/generators | library | MIT | JS (three.js r187) | dev branch 2026-12-17 | CarGenerator (lofted sedan/SUV/taxi), Bench, Hydrant, Streetlight, Trafficlight, Trashcan, City/Forest/Tree/Terrain generators | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| `threejs-procedural-planets` | threejs-procedural-planets (Greenheck) | library | MIT | JS (three.js) | commit 2025-02-02 | noise-displaced planet sphere + atmosphere shader | port | https://github.com/dgreenheck/threejs-procedural-planets |
| `uci-automobile` | UCI Automobile dataset (Schlimmer 1985) | dataset | CC BY 4.0 | CSV | static (1985 data) | 205 cars: wheelbase, length, width, height, body style | reference | https://archive.ics.uci.edu/dataset/10/automobile |
| `urdf-loader` | urdf-loaders (urdf-loader) | library | Apache-2.0 | JS (three.js) | v0.13.1, 2026-07-08; repo 2026-12-17 | load articulated URDF robots with joints in three.js | wrap | https://github.com/gkjohnson/urdf-loaders |
| `vitruvius` | Vitruvius, Ten Books on Architecture (Morgan tr. 1914), Book X | book | public domain (US), Gutenberg #20239 | text | Gutenberg | catapult/ballista proportions from a calibre module; water wheels, water screw, Ctesibius pump, hoists | port | https://www.gutenberg.org/ebooks/20239 |
| `wa-facilities` | World Athletics Track and Field Facilities Manual (2019 ed. ch.1-3; 2008 ch.4-8) | spec | free to read | PDF | 2019/2008 + 2026 short-track marking plan | 400 m track geometry, lanes, jump/throw areas | reference | https://worldathletics.org/about-iaaf/documents/technical-information |
| `wfc-js` | wavefunctioncollapse (Chapelier) | library | MIT | JS | v2.1.0, 2021-03-27 | JS port of WFC (simple tiled + overlapping) | wrap | https://github.com/kchapelier/wavefunctioncollapse |
| `wfc-mxgmn` | WaveFunctionCollapse (Gumin) | library | MIT | C# | commit 2026-03-21 | tile/overlap WFC for kit assembly | port | https://github.com/mxgmn/WaveFunctionCollapse |
| `wigley-1934` | Wigley hull: Wigley, Proc. Royal Society A 144 (1934) | paper | public formula | formula | 1934 (DOI checked via Crossref) | analytic parabolic hull y = B/2 (1-(2x/L)^2)(1-(z/T)^2) | port | https://doi.org/10.1098/rspa.1934.0039 |
| `yu-2011` | Yu, Yeung, Tang, Terzopoulos, Chan, Osher: Make It Home, SIGGRAPH 2011 (ToG 30:4) | paper | paper (no code) | - | 2011 (DOI checked via Crossref) | furniture arrangement by simulated annealing over accessibility/visibility/pairwise terms | port | https://doi.org/10.1145/1964921.1964981 |
