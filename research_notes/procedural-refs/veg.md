# Vegetation and agriculture — how to make them, and what exists (2026-12-17)

Tree file: `tree-veg.txt` (vegetation 94, agriculture 37). Machine-readable copy: `veg.json`.

## Summary

1. Almost all vegetation is **one botanical kernel** (skeleton growth + organ instancing) with species presets: trees, shrubs, flowers, crops, cacti differ in rules, not code. Tropical/arid rosette forms need a second small axis-plus-crown generator (Hallé architectures).
2. Best JS starting points: **@casmo/tree.js** (MIT, 29 species, shrubs, climbers, 7 styles, growth/season/wind, glTF export; needs three ≥0.187 WebGPU, so bake it in Playwright and port its Plant Definition JSON), **EZ-Tree** (MIT, three.js, LODs) and three.js r185+ **TreeGenerator/ForestGenerator** (MIT). Weber-Penn code (Sapling, tree-gen, Arbaro) is all GPL: port from the 1995 paper.
3. Grass and ground cover at scale are a **runtime GPU shader** (Ghost of Tsushima / Quick_Grass MIT), with baked tufts only for LOD0 and the catalog. Scenes (forest, meadow, field) are **layouts**: Poisson/density-map scatter (Horizon Zero Dawn) + multi-level ecosystem rules (Deussen 1998, Lane 2002; Makowski 2019 as the high end, no code).
4. Crops: one generator per morphology with a **growth-stage param keyed to BBCH codes** (CC BY 4.0 spec); ADEL/L-Py (CeCILL) give real organ sizes per stage. Farm props are one-offs/kits with real dimensions (FAO 2011 rural structures, Langstroth hive spec).
5. CC0 sources to seed/benchmark: Poly Haven (522 models, ~110 nature), Quaternius (Stylized Nature MegaKit, Ultimate Nature, Crops, Farm), Kenney Nature Kit, ambientCG textures. Avoid: Megascans/Fab (no redistribution), CC BY-NC demos (terra, Webb space colonization).

Verification: GitHub REST API was blocked in this session; repos were checked by a depth-1 `git fetch` (last commit date) + the LICENSE file from raw.githubusercontent.com, npm packages on registry.npmjs.org, Blender extensions on the extensions.blender.org API, papers by DOI (doi.org handle API, Crossref). algorithmicbotany.org did not resolve from here.

## Groups

### vegetation — Vegetation (root)
Method: generator (+ layout); most plants are one botanical kernel (skeleton + organs) with species presets; scenes are layouts of them.
Signature/hard parts: sharing one kernel across trees, shrubs, flowers, crops without it turning into SpeedTree.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |
| Prusinkiewicz P., Lindenmayer A. The Algorithmic Beauty of Plants. Springer 1990 (`abop-1990`) | book | free PDF on algorithmicbotany.org (site unreachable from here: unverified) | - | 1990 | L-systems, turtle, phyllotaxis, inflorescences, leaves, flowers, cacti | port | https://doi.org/10.1007/978-1-4613-8476-2 |
| Weber J., Penn J. Creation and rendering of realistic trees. SIGGRAPH 1995, 119-128 (`weber-penn-1995`) | paper | paper | - | 1995; open code: tree-gen, Sapling, Arbaro (all GPL) | parametric multi-level branching: splits, curve, taper, leaf placement, pruning envelope | port | https://doi.org/10.1145/218380.218427 |
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |

### trees — Trees (`vegetation`)
Method: generator; one tree generator (Weber-Penn levels + space-colonization/self-organising option) makes all real species as presets; LOD0-2 from one skeleton + far billboard/blob.
Signature/hard parts: leaf cards that look good at 3 LODs, wind, bark UVs on branch joins, species look from few params.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |
| EZ-Tree (`ez-tree`) | library | MIT (code; bark/leaf texture sources unverified) | JS, three.js | npm 1.1.0 2026-01-15; last commit 2026-07-16 | parametric trees and bushes, presets ash/aspen/oak/pine/bush/trellis, seed, LODs from one skeleton, raw branch+leaf geometry | port | https://github.com/dgreenheck/ez-tree |
| three.js TreeGenerator (examples/jsm/generators) (`three-treegenerator`) | library | MIT | JS, three.js r185+ (material uses three/webgpu TSL) | in three 0.187.0, 2026-10-30 | branch skeleton only: pipe-model radii, golden-angle roll, phototropism, droop, root flare, seed | port (geometry part; threepipe is on r168-modded) | https://github.com/mrdoob/three.js/blob/master/examples/jsm/generators/TreeGenerator.js |
| Weber J., Penn J. Creation and rendering of realistic trees. SIGGRAPH 1995, 119-128 (`weber-penn-1995`) | paper | paper | - | 1995; open code: tree-gen, Sapling, Arbaro (all GPL) | parametric multi-level branching: splits, curve, taper, leaf placement, pruning envelope | port | https://doi.org/10.1145/218380.218427 |
| Runions A., Lane B., Prusinkiewicz P. Modeling trees with a space colonization algorithm. Eurographics Workshop on Natural Phenomena 2007, 63-70 (`runions-2007`) | paper | paper | - | 2007; many small MIT ports, no official code | crown-shape-driven branching from attractor points | port | https://doi.org/10.2312/NPH/NPH07/063-070 |
| Palubicki W., Horel K., Longay S., Runions A., Lane B., Mech R., Prusinkiewicz P. Self-organizing tree models for image synthesis. ACM TOG 28(3), SIGGRAPH 2009 (`palubicki-2009`) | paper | paper | - | 2009; no official code | bud fate by light and space competition; shade, pruning, wind-shaped and dead branches | port | https://doi.org/10.1145/1576246.1531364 |
| Sapling Tree Gen (Blender extension) (`sapling`) | tool | GPL-3.0-or-later | Python (Blender >=5.2) | v1.3.4; repo commit 2026-12-16 | Weber & Penn trees, leaves, armature, presets (willow, palm, aspen…) | wrap (run in a Blender sandbox for reference meshes) / reference | https://projects.blender.org/extensions/add_curve_sapling |
| SpeedTree (`speedtree`) | tool | commercial | C++ / Unreal / Unity | unverified | industry tree modeller: generator nodes, wind, LOD, billboards | reference only (look, parameter ideas) | https://store.speedtree.com/ |

### broadleaf — Broadleaf trees (`vegetation/trees`)
Method: generator; 14 species are presets of the tree kernel; Casmo tree.js already has oak, maple, birch, beech, cherry, chestnut, baobab, olive and fruit trees.
Signature/hard parts: willow droop, banyan aerial roots, linden/poplar silhouettes; seasonal leaf colour + bare winter state.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |
| EZ-Tree (`ez-tree`) | library | MIT (code; bark/leaf texture sources unverified) | JS, three.js | npm 1.1.0 2026-01-15; last commit 2026-07-16 | parametric trees and bushes, presets ash/aspen/oak/pine/bush/trellis, seed, LODs from one skeleton, raw branch+leaf geometry | port | https://github.com/dgreenheck/ez-tree |
| Weber J., Penn J. Creation and rendering of realistic trees. SIGGRAPH 1995, 119-128 (`weber-penn-1995`) | paper | paper | - | 1995; open code: tree-gen, Sapling, Arbaro (all GPL) | parametric multi-level branching: splits, curve, taper, leaf placement, pruning envelope | port | https://doi.org/10.1145/218380.218427 |
| Palubicki W., Horel K., Longay S., Runions A., Lane B., Mech R., Prusinkiewicz P. Self-organizing tree models for image synthesis. ACM TOG 28(3), SIGGRAPH 2009 (`palubicki-2009`) | paper | paper | - | 2009; no official code | bud fate by light and space competition; shade, pruning, wind-shaped and dead branches | port | https://doi.org/10.1145/1576246.1531364 |
| tree-gen (Weber-Penn for Blender) (`tree-gen`) | tool | GPL-3.0 | Python (Blender) | last commit 2025-07-11 | full Weber & Penn 1995 parameter set with species presets | reference (GPL: port from the paper, not the code) | https://github.com/friggog/tree-gen |
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |
| proctree.js (`proctree-js`) | library | BSD-3-Clause-style (header of proctree.js) | JS | last commit 2017-12-28; npm proctree 0.1.1 2017 | classic SnappyTree parametric trunk + twig cards | reference | https://github.com/supereggbert/proctree.js |
| Quixel Megascans on Fab (`megascans-fab`) | asset-pack | Fab Standard License: no standalone redistribution | FBX/glTF | free again since Nov 2026 (press) | photoscanned plants and ground cover | avoid (cannot go into a free catalog) | https://www.fab.com/ |

Asset notes (method differs or needs a note):
- `willow`: generator — broadleaf preset with long pendulous terminal branches (gravitropism < 0) (`weber-penn-1995`, `sapling`).
- `banyan`: generator + simulation — aerial roots drop from branches and thicken into pillar trunks: grow-down pass after the crown (`halle-1978`).

### conifer — Conifers (`vegetation/trees`)
Method: generator; monopodial whorls: simple rule-based generator (Weber-Penn shape ratios) with needle-cluster cards.
Signature/hard parts: needles at LOD0 without millions of tris; cypress/juniper columnar forms; redwood scale.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |
| EZ-Tree (`ez-tree`) | library | MIT (code; bark/leaf texture sources unverified) | JS, three.js | npm 1.1.0 2026-01-15; last commit 2026-07-16 | parametric trees and bushes, presets ash/aspen/oak/pine/bush/trellis, seed, LODs from one skeleton, raw branch+leaf geometry | port | https://github.com/dgreenheck/ez-tree |
| Weber J., Penn J. Creation and rendering of realistic trees. SIGGRAPH 1995, 119-128 (`weber-penn-1995`) | paper | paper | - | 1995; open code: tree-gen, Sapling, Arbaro (all GPL) | parametric multi-level branching: splits, curve, taper, leaf placement, pruning envelope | port | https://doi.org/10.1145/218380.218427 |
| Sapling Tree Gen (Blender extension) (`sapling`) | tool | GPL-3.0-or-later | Python (Blender >=5.2) | v1.3.4; repo commit 2026-12-16 | Weber & Penn trees, leaves, armature, presets (willow, palm, aspen…) | wrap (run in a Blender sandbox for reference meshes) / reference | https://projects.blender.org/extensions/add_curve_sapling |
| Modular Tree (MTree) (`modular-tree`) | tool | GPL-3.0-or-later | Python + C++ (Blender >=4.5) | extension v5.6.0 (listed 2026-12-17) | node-based trunk/branch/leaf growth, wind, LOD | reference | https://extensions.blender.org/add-ons/modular-tree/ |
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |

### tropical — Tropical trees (`vegetation/trees`)
Method: generator; not branch-recursive like broadleaf: palms, bananas, bamboo, tree-ferns are axis + crown-of-leaves models (Hallé architectures) — a second small generator.
Signature/hard parts: frond/leaf blade geometry with splits and droop; bamboo culm nodes; mangrove/banyan prop roots.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Hallé F., Oldeman R.A.A., Tomlinson P.B. Tropical Trees and Forests: An Architectural Analysis. Springer 1978 (`halle-1978`) | book | book (copyright) | - | 1978 | 23 architectural models of tree growth (Corner, Rauh, Troll…); palms, mangroves, tropical forms | reference (one preset family per architecture model) | https://doi.org/10.1007/978-3-642-81190-6 |
| Prusinkiewicz P., Lindenmayer A. The Algorithmic Beauty of Plants. Springer 1990 (`abop-1990`) | book | free PDF on algorithmicbotany.org (site unreachable from here: unverified) | - | 1990 | L-systems, turtle, phyllotaxis, inflorescences, leaves, flowers, cacti | port | https://doi.org/10.1007/978-1-4613-8476-2 |
| Sapling Tree Gen (Blender extension) (`sapling`) | tool | GPL-3.0-or-later | Python (Blender >=5.2) | v1.3.4; repo commit 2026-12-16 | Weber & Penn trees, leaves, armature, presets (willow, palm, aspen…) | wrap (run in a Blender sandbox for reference meshes) / reference | https://projects.blender.org/extensions/add_curve_sapling |
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |

Asset notes (method differs or needs a note):
- `mangrove`: generator + simulation — stilt/prop roots arching from trunk into water; same grow-down pass as banyan (`halle-1978`).
- `palm`: generator — single axis (Corner model), ringed trunk, frond arcs with leaflets; coconut lean (`halle-1978`, `sapling`).
- `bamboo`: generator + layout — culm with nodes and leaf sprays; usually shipped as a clump layout (`halle-1978`, `abop-1990`).

### arid — Dry-land trees (`vegetation/trees`)
Method: generator; acacia/mesquite are tree-kernel presets (flat crown, zig-zag branches); joshua and dragon tree are dichotomous forks with leaf rosettes (Hallé Leeuwenberg model).
Signature/hard parts: leaf rosettes at tips; thorny small leaves read as texture not geometry.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |
| Hallé F., Oldeman R.A.A., Tomlinson P.B. Tropical Trees and Forests: An Architectural Analysis. Springer 1978 (`halle-1978`) | book | book (copyright) | - | 1978 | 23 architectural models of tree growth (Corner, Rauh, Troll…); palms, mangroves, tropical forms | reference (one preset family per architecture model) | https://doi.org/10.1007/978-3-642-81190-6 |
| Weber J., Penn J. Creation and rendering of realistic trees. SIGGRAPH 1995, 119-128 (`weber-penn-1995`) | paper | paper | - | 1995; open code: tree-gen, Sapling, Arbaro (all GPL) | parametric multi-level branching: splits, curve, taper, leaf placement, pruning envelope | port | https://doi.org/10.1145/218380.218427 |
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |

### special-trees — Dead, burnt and seasonal trees (`vegetation/trees`)
Method: generator; same tree kernel with leaves off, broken/pruned branches, char/snow material layers.
Signature/hard parts: broken-end caps, hollow trunks, believable char shader.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Palubicki W., Horel K., Longay S., Runions A., Lane B., Mech R., Prusinkiewicz P. Self-organizing tree models for image synthesis. ACM TOG 28(3), SIGGRAPH 2009 (`palubicki-2009`) | paper | paper | - | 2009; no official code | bud fate by light and space competition; shade, pruning, wind-shaped and dead branches | port | https://doi.org/10.1145/1576246.1531364 |
| EZ-Tree (`ez-tree`) | library | MIT (code; bark/leaf texture sources unverified) | JS, three.js | npm 1.1.0 2026-01-15; last commit 2026-07-16 | parametric trees and bushes, presets ash/aspen/oak/pine/bush/trellis, seed, LODs from one skeleton, raw branch+leaf geometry | port | https://github.com/dgreenheck/ez-tree |
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |
| ambientCG (`ambientcg`) | asset-pack | CC0 | PBR textures | live site (2026-12-17) | bark, leaf, ground, soil, hay, straw, wood textures for generated meshes | source | https://ambientcg.com/ |

### stylized-trees — Stylized trees (`vegetation`)
Method: generator; tiny generators: trunk + primitive crown (sphere/cone/voxel stack) with noise and spherical normals for toon shading.
Signature/hard parts: consistent style across sets; fluffy look needs normal tricks not geometry.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Quaternius Stylized Nature MegaKit (`quaternius-stylized-nature`) | asset-pack | CC0 | FBX/OBJ/glTF/blend | July 2024 | 116 models: 40 trees (7 swappable leaf types), 35 plants and flowers | source (stylized seed set + look reference) | https://quaternius.com/packs/stylizednaturemegakit.html |
| Kenney Nature Kit (`kenney-nature-kit`) | asset-pack | CC0 | glTF/FBX/OBJ (formats not stated on page) | released 2020-04-29 | 330 low-poly nature assets (trees, rocks, foliage) | source | https://kenney.nl/assets/nature-kit |
| Quaternius Ultimate Nature Pack (`quaternius-ultimate-nature`) | asset-pack | CC0 | FBX/OBJ/blend | June 2019 | 150 low-poly nature models | source | https://quaternius.com/packs/ultimatenature.html |
| Fluffy tree, anime style (three.js forum) (`fluffy-tree-thread`) | paper | forum post | JS, three.js | date unverified | stylized canopy: clusters of cards, spherical normals, alpha-cut leaves | reference | https://discourse.threejs.org/t/fluffy-tree-anime-style/86626 |
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |

### fantasy-trees — Fantasy trees (`vegetation`)
Method: generator (+ graph); tree kernel with extreme params (giant scale, twisted trunks, emissive organs) + graph for crystal clusters; mushroom tree is a fungi-generator scaled up.
Signature/hard parts: art direction more than algorithm; emissive/translucent materials; world-tree scale needs LOD + walkable roots.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |
| Palubicki W., Horel K., Longay S., Runions A., Lane B., Mech R., Prusinkiewicz P. Self-organizing tree models for image synthesis. ACM TOG 28(3), SIGGRAPH 2009 (`palubicki-2009`) | paper | paper | - | 2009; no official code | bud fate by light and space competition; shade, pruning, wind-shaped and dead branches | port | https://doi.org/10.1145/1576246.1531364 |
| Runions A., Lane B., Prusinkiewicz P. Modeling trees with a space colonization algorithm. Eurographics Workshop on Natural Phenomena 2007, 63-70 (`runions-2007`) | paper | paper | - | 2007; many small MIT ports, no official code | crown-shape-driven branching from attractor points | port | https://doi.org/10.2312/NPH/NPH07/063-070 |
| space-colonization (npm) (`space-colonization-js`) | library | MIT | JS | npm 0.2.0 2016-11-14 (dormant) | 3D space-colonization skeleton growth | reference (tiny; reimplement from Runions 2007) | https://github.com/nicknikolov/space-colonization |
| lindenmayer (`lindenmayer`) | library | MIT | JS | npm 1.5.4 2020-06-12; last commit 2024-07-03 | parametric, stochastic, context-sensitive L-systems; string rewriting only (we write the 3D turtle) | wrap | https://github.com/nylki/lindenmayer |
| 2D space colonization experiments (Jason Webb) (`webb-space-colonization`) | tool | CC BY-NC-SA 4.0 | JS | last commit 2025-11-27 | 2D venation/branching demos, attractor shapes, obstacles | avoid (non-commercial); ideas only | https://github.com/jasonwebb/2d-space-colonization-experiments |

Asset notes (method differs or needs a note):
- `crystal-tree`: graph — crystal clusters (prisms with pointed caps) along a tree skeleton (`lindenmayer`).

### shrubs — Shrubs (`vegetation`)
Method: generator; shrub = many stems from the ground (tree kernel with no trunk) + leaf/flower/berry organs; lavender and heather are dense spike clumps.
Signature/hard parts: dense foliage at low cost; flowers and berries as instanced organs; tumbleweed is a sphere-packed twig ball.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |
| EZ-Tree (`ez-tree`) | library | MIT (code; bark/leaf texture sources unverified) | JS, three.js | npm 1.1.0 2026-01-15; last commit 2026-07-16 | parametric trees and bushes, presets ash/aspen/oak/pine/bush/trellis, seed, LODs from one skeleton, raw branch+leaf geometry | port | https://github.com/dgreenheck/ez-tree |
| Prusinkiewicz P., Lindenmayer A. The Algorithmic Beauty of Plants. Springer 1990 (`abop-1990`) | book | free PDF on algorithmicbotany.org (site unreachable from here: unverified) | - | 1990 | L-systems, turtle, phyllotaxis, inflorescences, leaves, flowers, cacti | port | https://doi.org/10.1007/978-1-4613-8476-2 |
| lindenmayer (`lindenmayer`) | library | MIT | JS | npm 1.5.4 2020-06-12; last commit 2024-07-03 | parametric, stochastic, context-sensitive L-systems; string rewriting only (we write the 3D turtle) | wrap | https://github.com/nylki/lindenmayer |
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |

Asset notes (method differs or needs a note):
- `tumbleweed`: generator + simulation — twig ball by space colonization inside a sphere; rolls with physics at runtime (`runions-2007`).

### ground-cover — Grass and ground cover (`vegetation`)
Method: generator (+ shader); single tufts are tiny generators (blade strips); at scale grass is a GPU instanced-blade shader, not baked meshes.
Signature/hard parts: millions of blades, wind, LOD, trampling; matching baked tuft and runtime field look.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Quick_Grass (SimonDev) (`quick-grass`) | library | MIT | JS, three.js | last commit 2023-11-15 | GPU grass: instanced blades in tiles, LOD, wind, terrain | port | https://github.com/simondevyoutube/Quick_Grass |
| Wohllaib E. Procedural grass in Ghost of Tsushima. GDC 2021 Advanced Graphics Summit (`wohllaib-2021`) | paper | talk | - | 2021 (GDC Vault; slides paywalled) | GPU-generated blade grass: tiles, clumps, view-space widening, wind, LOD | port (method) | https://gdcvault.com/play/1027214/ |
| three-grass-demo (`three-grass-demo`) | library | MIT | JS, three.js | last commit 2021-08-13 | instanced grass shader, wind, height field | reference | https://github.com/James-Smyth/three-grass-demo |
| al-ro grass (`al-ro-grass`) | tool | no licence file found | JS, WebGL | site repo commit 2026-11-12 | instanced blade grass with wind + write-up | reference | https://al-ro.github.io/projects/grass |
| How to make the fluffiest grass with three.js (Codrops) (`codrops-fluffy-grass`) | paper | article | JS, three.js | 2025-02-04 | stylized grass: colour gradients, clumps, wind | reference | https://tympanus.net/codrops/2025/02/04/how-to-make-the-fluffiest-grass-with-three-js/ |
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |
| terra (spacejack) (`terra-grass`) | tool | CC BY-NC 4.0 | JS, three.js | last commit 2020-04-04 | large grass field + terrain demo | avoid (non-commercial) | https://github.com/spacejack/terra |

Asset notes (method differs or needs a note):
- `meadow-patch`: layout — tufts + flowers scattered with Poisson density (`poisson-disk-sampling`, `quick-grass`).
- `moss`: shader — a ground/bark material with a shell or decal layer, not a mesh (`ambientcg`, `poly-haven`).

### flowers — Flowers (`vegetation`)
Method: generator; one flower generator from botanical structure: floral diagram (whorl counts) + inflorescence type + petal shape curves; species are presets.
Signature/hard parts: petal shape and curl, many-petal roses, orchid zygomorphy; flower-bed is a layout.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Ijiri T., Owada S., Okabe M., Igarashi T. Floral diagrams and inflorescences: interactive flower modeling using botanical structural constraints. ACM TOG 24(3), SIGGRAPH 2005 (`ijiri-2005`) | paper | paper | - | 2005; no code | flower = floral diagram (whorls, organ counts) + inflorescence type (raceme, umbel, panicle…) | port (as the parameter schema) | https://doi.org/10.1145/1073204.1073253 |
| Prusinkiewicz P., Lindenmayer A. The Algorithmic Beauty of Plants. Springer 1990 (`abop-1990`) | book | free PDF on algorithmicbotany.org (site unreachable from here: unverified) | - | 1990 | L-systems, turtle, phyllotaxis, inflorescences, leaves, flowers, cacti | port | https://doi.org/10.1007/978-1-4613-8476-2 |
| Vogel H. A better way to construct the sunflower head. Mathematical Biosciences 44, 1979, 179-189 (`vogel-1979`) | paper | paper | - | 1979 | golden-angle disc phyllotaxis r = c*sqrt(n) | port | https://doi.org/10.1016/0025-5564(79)90080-4 |
| nonflowers (`nonflowers`) | tool | MIT | JS (2D canvas) | last commit 2018-12-14 | procedural 2D plants, Chinese-painting style: leaf/petal/stem shape functions | reference | https://github.com/LingDong-/nonflowers |
| Procedural-Flower (Platane) (`procedural-flower`) | tool | MIT-style (LICENSE) | JS | last commit 2024-06-03 | procedural flower drawing (petal curves, colours) | reference | https://github.com/Platane/Procedural-Flower |
| Quaternius Stylized Nature MegaKit (`quaternius-stylized-nature`) | asset-pack | CC0 | FBX/OBJ/glTF/blend | July 2024 | 116 models: 40 trees (7 swappable leaf types), 35 plants and flowers | source (stylized seed set + look reference) | https://quaternius.com/packs/stylizednaturemegakit.html |

Asset notes (method differs or needs a note):
- `flower-bed`: layout — bed edge + flower presets in rows or clumps (`poisson-disk-sampling`, `ijiri-2005`).

### succulents — Cacti and succulents (`vegetation`)
Method: generator; phyllotaxis on a body: ribs + areoles by spiral packing (saguaro, barrel); pads/segments by L-system (prickly pear, cholla); rosettes (agave, aloe, yucca).
Signature/hard parts: spines as instanced micro-geometry or alpha cards; rosette leaf curl.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Fowler D.R., Prusinkiewicz P., Battjes J. A collision-based model of spiral phyllotaxis. SIGGRAPH 1992, 361-368 (`fowler-1992`) | paper | paper | - | 1992; no code | spiral organ packing on cylinders/cones: cactus ribs and areoles, cones, flower heads | port | https://doi.org/10.1145/133994.134093 |
| Vogel H. A better way to construct the sunflower head. Mathematical Biosciences 44, 1979, 179-189 (`vogel-1979`) | paper | paper | - | 1979 | golden-angle disc phyllotaxis r = c*sqrt(n) | port | https://doi.org/10.1016/0025-5564(79)90080-4 |
| Prusinkiewicz P., Lindenmayer A. The Algorithmic Beauty of Plants. Springer 1990 (`abop-1990`) | book | free PDF on algorithmicbotany.org (site unreachable from here: unverified) | - | 1990 | L-systems, turtle, phyllotaxis, inflorescences, leaves, flowers, cacti | port | https://doi.org/10.1007/978-1-4613-8476-2 |
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |

### aquatic-plants — Aquatic plants (`vegetation`)
Method: generator (+ shader); kelp/seagrass are ribbon chains with a current-sway vertex shader; water-lily a pad+flower generator; algae a surface shader/decal.
Signature/hard parts: underwater motion; nothing open and good found for kelp specifically.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Prusinkiewicz P., Lindenmayer A. The Algorithmic Beauty of Plants. Springer 1990 (`abop-1990`) | book | free PDF on algorithmicbotany.org (site unreachable from here: unverified) | - | 1990 | L-systems, turtle, phyllotaxis, inflorescences, leaves, flowers, cacti | port | https://doi.org/10.1007/978-1-4613-8476-2 |
| Quick_Grass (SimonDev) (`quick-grass`) | library | MIT | JS, three.js | last commit 2023-11-15 | GPU grass: instanced blades in tiles, LOD, wind, terrain | port | https://github.com/simondevyoutube/Quick_Grass |
| Wohllaib E. Procedural grass in Ghost of Tsushima. GDC 2021 Advanced Graphics Summit (`wohllaib-2021`) | paper | talk | - | 2021 (GDC Vault; slides paywalled) | GPU-generated blade grass: tiles, clumps, view-space widening, wind, LOD | port (method) | https://gdcvault.com/play/1027214/ |

Asset notes (method differs or needs a note):
- `algae`: shader — surface film or decal on water/rock (`ambientcg`).

### fungi — Mushrooms (`vegetation`)
Method: generator; lathe profile (cap, gills, stem, volva) + spots; cluster = small layout; glowing = emissive variant.
Signature/hard parts: gills detail at LOD0; no dedicated open library found — write it.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Prusinkiewicz P., Lindenmayer A. The Algorithmic Beauty of Plants. Springer 1990 (`abop-1990`) | book | free PDF on algorithmicbotany.org (site unreachable from here: unverified) | - | 1990 | L-systems, turtle, phyllotaxis, inflorescences, leaves, flowers, cacti | port | https://doi.org/10.1007/978-1-4613-8476-2 |
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |
| Quaternius Stylized Nature MegaKit (`quaternius-stylized-nature`) | asset-pack | CC0 | FBX/OBJ/glTF/blend | July 2024 | 116 models: 40 trees (7 swappable leaf types), 35 plants and flowers | source (stylized seed set + look reference) | https://quaternius.com/packs/stylizednaturemegakit.html |

### climbers — Vines and climbers (`vegetation`)
Method: simulation (+ generator); climbers must grow over a host mesh (wall, trellis, tree): particle/turtle growth with adhesion + gravity, then leaf instancing.
Signature/hard parts: host-mesh collision and adhesion; hanging curtains; baked variants need a canonical host.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |
| Hädrich T., Benes B., Deussen O., Pirk S. Interactive modeling and authoring of climbing plants. Computer Graphics Forum 36(2), Eurographics 2017, 49-61 (`haedrich-2017`) | paper | paper | - | 2017; no code found | particle-based climbers: adhesion, light, gravity, collisions with supports | reference | https://doi.org/10.1111/cgf.13106 |
| IvyGen (Blender extension, after Thomas Luft) (`ivygen`) | tool | GPL-2.0-or-later | Python (Blender >=4.2) | v0.1.5; repo commit 2025-03-09 | ivy growing over meshes: adhesion, gravity, leaves | reference | https://projects.blender.org/extensions/add_curve_ivygen |
| Runions A., Lane B., Prusinkiewicz P. Modeling trees with a space colonization algorithm. Eurographics Workshop on Natural Phenomena 2007, 63-70 (`runions-2007`) | paper | paper | - | 2007; many small MIT ports, no official code | crown-shape-driven branching from attractor points | port | https://doi.org/10.2312/NPH/NPH07/063-070 |

### potted — Potted and indoor plants (`vegetation`)
Method: kit (+ generator); pot (lathe generator) + soil + plant from the plant generators; bonsai is a tree-kernel preset with pruning.
Signature/hard parts: houseplant leaf shapes (monstera fenestration); bonsai styling rules.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |
| EZ-Tree (`ez-tree`) | library | MIT (code; bark/leaf texture sources unverified) | JS, three.js | npm 1.1.0 2026-01-15; last commit 2026-07-16 | parametric trees and bushes, presets ash/aspen/oak/pine/bush/trellis, seed, LODs from one skeleton, raw branch+leaf geometry | port | https://github.com/dgreenheck/ez-tree |
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |
| Prusinkiewicz P., Lindenmayer A. The Algorithmic Beauty of Plants. Springer 1990 (`abop-1990`) | book | free PDF on algorithmicbotany.org (site unreachable from here: unverified) | - | 1990 | L-systems, turtle, phyllotaxis, inflorescences, leaves, flowers, cacti | port | https://doi.org/10.1007/978-1-4613-8476-2 |

### fantasy-plants — Fantasy and alien plants (`vegetation`)
Method: generator (+ graph); recombine organ generators (traps, bulbs, tentacles) under a graph; emissive variants.
Signature/hard parts: art direction; avoid looking like noise.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Prusinkiewicz P., Lindenmayer A. The Algorithmic Beauty of Plants. Springer 1990 (`abop-1990`) | book | free PDF on algorithmicbotany.org (site unreachable from here: unverified) | - | 1990 | L-systems, turtle, phyllotaxis, inflorescences, leaves, flowers, cacti | port | https://doi.org/10.1007/978-1-4613-8476-2 |
| lindenmayer (`lindenmayer`) | library | MIT | JS | npm 1.5.4 2020-06-12; last commit 2024-07-03 | parametric, stochastic, context-sensitive L-systems; string rewriting only (we write the 3D turtle) | wrap | https://github.com/nylki/lindenmayer |
| nonflowers (`nonflowers`) | tool | MIT | JS (2D canvas) | last commit 2018-12-14 | procedural 2D plants, Chinese-painting style: leaf/petal/stem shape functions | reference | https://github.com/LingDong-/nonflowers |
| tree.js (@casmo/tree.js) (`casmo-tree-js`) | library | MIT | JS/TS, three.js >=0.187 WebGPURenderer + TSL (falls back to WebGL2) | npm 1.1.0, 2026-12-11 (1.0 rename is weeks old) | 29 tree species (oak, birch, beech, cherry, chestnut, baobab, olive, maple, cedar, juniper, pine, spruce, redwood…), 2 shrubs (rose, hydrangea), 6 climbers (ivy, wisteria…) that grow over host meshes; 7 styles (low-poly…painterly); growth, season, wind; instanced forests; Plant Definition JSON; glTF export | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |

### agriculture — Agriculture (root)
Method: generator (+ layout, one-off); crops are plant generators with a growth-stage parameter; fields are layouts; props are one-offs with real dimensions.
Signature/hard parts: consistent growth stages across 13 crops; real sizes for pens and tools.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Meier U. (ed.) Growth stages of mono- and dicotyledonous plants, BBCH Monograph. Julius Kühn-Institut 2018 (`bbch-2018`) | spec | CC BY 4.0 | - | 2018 open edition (same content as 1997) | decimal codes 00-99 per crop (cereals, maize, rice, beet, potato, grape, hops, cotton…) for growth stages | reference (stage parameter schema) | https://www.openagrar.de/servlets/MCRFileNodeServlet/openagrar_derivate_00016780/BBCH%20ENGLISCH_%20.pdf |
| FAO. Rural structures in the tropics: design and development. Rome 2011 (successor of Farm structures in tropical climates, 1986) (`fao-2011`) | book | free to read; reuse non-commercial on request | - | 2011 | livestock housing, pens, stalls, coops, stores, irrigation structures with dimensions | reference (dimensions only) | https://www.fao.org/3/i2433e/i2433e00.htm |
| Quaternius Ultimate Crops (`quaternius-crops`) | asset-pack | CC0 | FBX/OBJ/glTF (unverified) | January 2020 | low-poly crops | source / reference | https://quaternius.com/packs/ultimatecrops.html |
| Quaternius Farm Buildings (`quaternius-farm`) | asset-pack | CC0 | FBX/OBJ (unverified) | September 2018 | low-poly farm buildings and props | source / reference | https://quaternius.com/packs/farmbuildings.html |

### crops — Crops (each with growth stages) (`agriculture`)
Method: generator (+ layout); each crop is a plant generator whose stage param follows BBCH codes (seeded, sprout, growing, ripe, harvested); fields are row layouts.
Signature/hard parts: 13 morphologies (grass cereals, vines, bushes, root crops); stage continuity; row instancing at field scale.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Meier U. (ed.) Growth stages of mono- and dicotyledonous plants, BBCH Monograph. Julius Kühn-Institut 2018 (`bbch-2018`) | spec | CC BY 4.0 | - | 2018 open edition (same content as 1997) | decimal codes 00-99 per crop (cereals, maize, rice, beet, potato, grape, hops, cotton…) for growth stages | reference (stage parameter schema) | https://www.openagrar.de/servlets/MCRFileNodeServlet/openagrar_derivate_00016780/BBCH%20ENGLISCH_%20.pdf |
| ADEL (OpenAlea) (`openalea-adel`) | library | CeCILL-C | Python | last commit 2026-09-01 | wheat/maize 3D architecture over thermal time (leaf, stem, ear sizes per stage) | reference (numbers for crop stages) | https://github.com/openalea/adel |
| L-Py (OpenAlea) (`lpy`) | tool | CeCILL (GPL-compatible) | Python + C++ | last commit 2026-11-23 | L-systems with Python rules, plant architecture and crop examples | reference | https://github.com/openalea/lpy |
| Prusinkiewicz P., Lindenmayer A. The Algorithmic Beauty of Plants. Springer 1990 (`abop-1990`) | book | free PDF on algorithmicbotany.org (site unreachable from here: unverified) | - | 1990 | L-systems, turtle, phyllotaxis, inflorescences, leaves, flowers, cacti | port | https://doi.org/10.1007/978-1-4613-8476-2 |
| Quaternius Ultimate Crops (`quaternius-crops`) | asset-pack | CC0 | FBX/OBJ/glTF (unverified) | January 2020 | low-poly crops | source / reference | https://quaternius.com/packs/ultimatecrops.html |
| @three.ez/instanced-mesh (`instanced-mesh`) | library | MIT | JS/TS, three.js | npm 0.3.16 2026-07-26; last commit 2026-10-06 | InstancedMesh2: per-instance frustum cull, BVH, LOD, sorting | wrap (runtime for scenes) | https://github.com/three-ez/instanced-mesh |

### field-elements — Field elements (`agriculture`)
Method: one-off (+ generator); mostly simple props: hay bale/haystack/trough/beehive as dimensioned generators; scarecrow and feed-sack one-off; plowed-field and ditch are terrain patches.
Signature/hard parts: straw look (shader + cards); plowed furrows as displacement not geometry.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Texas A&M AgriLife Extension. Beekeeping equipment: hive boxes (ENTO-100) (`tamu-ento-100`) | spec | extension publication | - | 2021 | Langstroth box sizes (10-frame deep ~18 3/8 x 14 3/4 in inside, 9 5/8 in tall; medium, shallow) | reference | https://extensionentomology.tamu.edu/wp-content/uploads/2021/01/Beekeeping-Equipment-Hive-Boxes-ENTO-100.pdf |
| FAO. Rural structures in the tropics: design and development. Rome 2011 (successor of Farm structures in tropical climates, 1986) (`fao-2011`) | book | free to read; reuse non-commercial on request | - | 2011 | livestock housing, pens, stalls, coops, stores, irrigation structures with dimensions | reference (dimensions only) | https://www.fao.org/3/i2433e/i2433e00.htm |
| Quaternius Farm Buildings (`quaternius-farm`) | asset-pack | CC0 | FBX/OBJ (unverified) | September 2018 | low-poly farm buildings and props | source / reference | https://quaternius.com/packs/farmbuildings.html |
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |
| ambientCG (`ambientcg`) | asset-pack | CC0 | PBR textures | live site (2026-12-17) | bark, leaf, ground, soil, hay, straw, wood textures for generated meshes | source | https://ambientcg.com/ |

Asset notes (method differs or needs a note):
- `plowed-field`: shader + layout — furrow displacement/normal on a terrain patch + clod scatter (`ambientcg`).
- `irrigation-ditch`: kit — channel segments that follow a spline, with gates (`fao-2011`).
- `compost-heap`: simulation + one-off — pile of debris settled by rigid-body drop, then decimated (`ambientcg`).
- `feed-sack`: simulation — cloth/soft-body sack filled and settled (`ambientcg`).
- `beehive`: generator — stacked Langstroth boxes from spec sizes: deep/medium/shallow + lid + stand (`tamu-ento-100`).
- `hay-bale`: generator — square or round bale with straw cards/shader; strings (`ambientcg`).

### livestock-pens — Livestock housing (`agriculture`)
Method: kit (+ generator); fences, planks, posts, roofs on a grid; coop/sty/hutch/stall are kit assemblies with size params from FAO dimensions.
Signature/hard parts: sizes per animal; weathered wood variety.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| FAO. Rural structures in the tropics: design and development. Rome 2011 (successor of Farm structures in tropical climates, 1986) (`fao-2011`) | book | free to read; reuse non-commercial on request | - | 2011 | livestock housing, pens, stalls, coops, stores, irrigation structures with dimensions | reference (dimensions only) | https://www.fao.org/3/i2433e/i2433e00.htm |
| Quaternius Farm Buildings (`quaternius-farm`) | asset-pack | CC0 | FBX/OBJ (unverified) | September 2018 | low-poly farm buildings and props | source / reference | https://quaternius.com/packs/farmbuildings.html |
| ambientCG (`ambientcg`) | asset-pack | CC0 | PBR textures | live site (2026-12-17) | bark, leaf, ground, soil, hay, straw, wood textures for generated meshes | source | https://ambientcg.com/ |

### farm-tools — Farm tools (`agriculture`)
Method: one-off (+ source); handheld tools are simple one-offs (lathe handles + blade/bucket shapes); take CC0 scans where they exist.
Signature/hard parts: era variants (wooden vs steel); nothing procedural needed.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use (port / wrap / reference / avoid) | URL |
|---|---|---|---|---|---|---|---|
| Poly Haven models (`poly-haven`) | asset-pack | CC0 | glTF/blend via api.polyhaven.com | 522 models on 2026-12-17 | 57 plants, 20 trees, 32 ground cover: Namaqualand succulents, dead/quiver trunks, fir, jacaranda, island trees, fern, moss, grass, nettle, houseplants (anthurium, calathea, pachira); props wooden_bucket_01/02, watering_can_metal_01 | source | https://polyhaven.com/models |
| Quaternius Farm Buildings (`quaternius-farm`) | asset-pack | CC0 | FBX/OBJ (unverified) | September 2018 | low-poly farm buildings and props | source / reference | https://quaternius.com/packs/farmbuildings.html |
| ambientCG (`ambientcg`) | asset-pack | CC0 | PBR textures | live site (2026-12-17) | bark, leaf, ground, soil, hay, straw, wood textures for generated meshes | source | https://ambientcg.com/ |

Asset notes (method differs or needs a note):
- `bucket`: source — CC0 wooden buckets exist (`poly-haven`).
- `watering-can`: source — CC0 metal watering can exists (`poly-haven`).

## New scene-scale assets

Ids checked against all five tree files (`garden`, `hedge`, `jungle`, `savanna`, `wetland`, `park` are taken elsewhere, so not reused).

- `forest-temperate` — Temperate broadleaf forest — layout + simulation — `deussen-1998`, `lane-2002`, `makowski-2019`, `van-muijden-2017`, `poisson-disk-sampling`, `instanced-mesh`. multi-level placement (canopy → understorey → herbs) with competition/self-thinning; instanced LODs at runtime. Uses: oak, beech, birch, maple, linden, chestnut, bush, fern, moss, mushroom, grass-tuft, dead-tree. Variants: oak-beech, mixed, autumn, winter-bare.
- `forest-boreal` — Boreal / conifer forest — layout + simulation — `three-forestgenerator`, `deussen-1998`, `lane-2002`, `instanced-mesh`. conifers by altitude/slope mask, deadfall and moss understorey; far field as blobs. Uses: pine, spruce, fir, larch, juniper, dead-tree, burnt-tree, moss, heather, fern. Variants: taiga, snowy, after-fire.
- `rainforest-stand` — Tropical rainforest stand — layout — `halle-1978`, `lane-2002`, `makowski-2019`. emergent / canopy / understorey layers, lianas and epiphytes, dense ground ferns. Uses: rainforest-tree, palm, banana-plant, tree-fern, banyan, bamboo, hanging-vines, fern, orchid. Variants: lowland, cloud-forest.
- `mangrove-swamp` — Mangrove and cypress swamp — layout — `halle-1978`, `deussen-1998`. waterline band placement by depth; roots meet water plane. Uses: mangrove, bald-cypress, reeds, sedge, water-lily, algae. Variants: tropical-mangrove, southern-cypress.
- `meadow` — Meadow — layout + shader — `wohllaib-2021`, `quick-grass`, `van-muijden-2017`, `poisson-disk-sampling`. GPU grass field + flower clumps by density maps; seasons via colour. Uses: tall-grass, grass-tuft, meadow-patch, daisy, poppy, bluebell, sedge. Variants: spring, summer-dry, alpine.
- `orchard` — Orchard — layout — `casmo-tree-js`, `bbch-2018`, `instanced-mesh`. jittered grid rows of fruit trees, grass alleys, hives, ladders. Uses: fruit-tree, cherry, olive, grass-tuft, beehive, wheelbarrow, bucket. Variants: apple, cherry-blossom, olive-grove.
- `crop-field` — Crop field — layout — `bbch-2018`, `openalea-adel`, `quaternius-crops`, `instanced-mesh`. rows along a field polygon, stage param per field, headlands and tracks. Uses: wheat, corn, root-crop, leaf-crop, cotton, sugarcane, plowed-field, scarecrow, irrigation-ditch, hay-bale. Variants: seeded, growing, ripe, stubble.
- `rice-terraces` — Rice paddy terraces — layout + simulation — `bbch-2018`, `van-muijden-2017`. terraces cut along terrain contours, flooded paddies, bunds and ditches. Uses: rice, irrigation-ditch, sedge. Variants: flooded-seedling, green, ripe.
- `vineyard` — Vineyard / hop yard — layout — `bbch-2018`, `lindenmayer`. trellis rows with posts and wires; vines trained along wires. Uses: grape-vine, hops. Variants: trellis-rows, bush-vines, hop-poles.
- `tea-plantation` — Tea plantation — layout — `poisson-disk-sampling`, `instanced-mesh`. clipped tea hedges following contours on slopes. Uses: tea-bush. Variants: contour-rows.
- `flower-garden` — Flower garden — layout — `ijiri-2005`, `casmo-tree-js`. beds, borders and pots arranged by a planting plan. Uses: flower-bed, rose, rosebush, tulip, lavender, holly, potted-plant, window-box. Variants: cottage, formal, japanese.
- `desert-scrubland` — Desert scrubland — layout — `lane-2002`, `fowler-1992`, `poly-haven`. sparse clustered placement (nurse-plant clumping), open ground. Uses: saguaro, barrel-cactus, prickly-pear, cholla, agave, yucca, joshua-tree, sagebrush, tumbleweed, mesquite. Variants: sonoran, mojave, karoo.
- `savanna-woodland` — Savanna woodland — layout — `lane-2002`, `three-forestgenerator`. scattered acacias/baobabs over tall grass, fire-shaped clearings. Uses: acacia, baobab, tall-grass, grass-tuft. Variants: wet-season, dry-season.
- `kelp-forest` — Kelp forest — layout + shader — `wohllaib-2021`, `instanced-mesh`. kelp stands rising to the surface, seagrass beds, current sway shader. Uses: kelp, seagrass, algae. Variants: giant-kelp, seagrass-meadow.
- `bamboo-grove` — Bamboo grove — layout — `halle-1978`, `poisson-disk-sampling`. clumping or running bamboo with leaf litter. Uses: bamboo, fern, moss. Variants: clumping, running.
- `enchanted-forest` — Enchanted forest — layout — `casmo-tree-js`, `lane-2002`. fantasy trees and glowing fungi placed like a forest, with light pools. Uses: giant-mushroom-tree, glowing-tree, world-tree, crystal-tree, glowing-mushroom, mushroom-cluster, glowing-flower. Variants: glowing, haunted, crystal.
- `farmstead-yard` — Farmstead yard — layout — `fao-2011`, `quaternius-farm`. pens, coop, stacks and tools around a yard by FAO sizes. Uses: chicken-coop, pig-sty, animal-pen, haystack, hay-bale, trough, compost-heap, dog-house, milk-churn, pitchfork, wheelbarrow, feed-sack. Variants: smallholding, livestock-farm.
- `hedgerow` — Hedgerow field boundary — layout — `lane-2002`, `poisson-disk-sampling`. linear shrub mix with trees at intervals along a field edge. Uses: bush, berry-bush, holly, ivy-ground, oak. Variants: english, bocage.

## Eras and cultures

Not central for vegetation: the analogue is **biome/region plant sets**, which the scenes above carry as variants (temperate vs boreal vs tropical, Sonoran vs Karoo desert, English hedgerow vs bocage). For a consistent style set across species, use one renderer style over all presets (tree.js ships 7: low-poly, stylized, realistic, painterly, whimsical, enchanted, stylized-painterly) rather than per-asset art.
Farming by era and culture (medieval open-field ridge-and-furrow, Asian rice terraces, Mesoamerican milpa, Roman villa estates) is a layout concern that needs the buildings area's era references; no verified references were gathered here, so `eras` in `veg.json` is empty.

## All references

| id | Name | Kind | Licence | Use | URL |
|---|---|---|---|---|---|
| `casmo-tree-js` | tree.js (@casmo/tree.js) | library | MIT | wrap (bake GLBs in Playwright) + port definitions | https://github.com/Casmo/tree.js |
| `ez-tree` | EZ-Tree | library | MIT (code; bark/leaf texture sources unverified) | port | https://github.com/dgreenheck/ez-tree |
| `three-treegenerator` | three.js TreeGenerator (examples/jsm/generators) | library | MIT | port (geometry part; threepipe is on r168-modded) | https://github.com/mrdoob/three.js/blob/master/examples/jsm/generators/TreeGenerator.js |
| `three-forestgenerator` | three.js ForestGenerator | library | MIT | port (placement + far-field idea) | https://github.com/mrdoob/three.js/blob/master/examples/jsm/generators/ForestGenerator.js |
| `proctree-js` | proctree.js | library | BSD-3-Clause-style (header of proctree.js) | reference | https://github.com/supereggbert/proctree.js |
| `lindenmayer` | lindenmayer | library | MIT | wrap | https://github.com/nylki/lindenmayer |
| `space-colonization-js` | space-colonization (npm) | library | MIT | reference (tiny; reimplement from Runions 2007) | https://github.com/nicknikolov/space-colonization |
| `webb-space-colonization` | 2D space colonization experiments (Jason Webb) | tool | CC BY-NC-SA 4.0 | avoid (non-commercial); ideas only | https://github.com/jasonwebb/2d-space-colonization-experiments |
| `tree-gen` | tree-gen (Weber-Penn for Blender) | tool | GPL-3.0 | reference (GPL: port from the paper, not the code) | https://github.com/friggog/tree-gen |
| `sapling` | Sapling Tree Gen (Blender extension) | tool | GPL-3.0-or-later | wrap (run in a Blender sandbox for reference meshes) / reference | https://projects.blender.org/extensions/add_curve_sapling |
| `modular-tree` | Modular Tree (MTree) | tool | GPL-3.0-or-later | reference | https://extensions.blender.org/add-ons/modular-tree/ |
| `ivygen` | IvyGen (Blender extension, after Thomas Luft) | tool | GPL-2.0-or-later | reference | https://projects.blender.org/extensions/add_curve_ivygen |
| `lpy` | L-Py (OpenAlea) | tool | CeCILL (GPL-compatible) | reference | https://github.com/openalea/lpy |
| `openalea-adel` | ADEL (OpenAlea) | library | CeCILL-C | reference (numbers for crop stages) | https://github.com/openalea/adel |
| `quick-grass` | Quick_Grass (SimonDev) | library | MIT | port | https://github.com/simondevyoutube/Quick_Grass |
| `three-grass-demo` | three-grass-demo | library | MIT | reference | https://github.com/James-Smyth/three-grass-demo |
| `al-ro-grass` | al-ro grass | tool | no licence file found | reference | https://al-ro.github.io/projects/grass |
| `terra-grass` | terra (spacejack) | tool | CC BY-NC 4.0 | avoid (non-commercial) | https://github.com/spacejack/terra |
| `codrops-fluffy-grass` | How to make the fluffiest grass with three.js (Codrops) | paper | article | reference | https://tympanus.net/codrops/2025/02/04/how-to-make-the-fluffiest-grass-with-three-js/ |
| `fluffy-tree-thread` | Fluffy tree, anime style (three.js forum) | paper | forum post | reference | https://discourse.threejs.org/t/fluffy-tree-anime-style/86626 |
| `instanced-mesh` | @three.ez/instanced-mesh | library | MIT | wrap (runtime for scenes) | https://github.com/three-ez/instanced-mesh |
| `poisson-disk-sampling` | poisson-disk-sampling | library | MIT | wrap | https://github.com/kchapelier/poisson-disk-sampling |
| `nonflowers` | nonflowers | tool | MIT | reference | https://github.com/LingDong-/nonflowers |
| `procedural-flower` | Procedural-Flower (Platane) | tool | MIT-style (LICENSE) | reference | https://github.com/Platane/Procedural-Flower |
| `poly-haven` | Poly Haven models | asset-pack | CC0 | source | https://polyhaven.com/models |
| `quaternius-stylized-nature` | Quaternius Stylized Nature MegaKit | asset-pack | CC0 | source (stylized seed set + look reference) | https://quaternius.com/packs/stylizednaturemegakit.html |
| `quaternius-ultimate-nature` | Quaternius Ultimate Nature Pack | asset-pack | CC0 | source | https://quaternius.com/packs/ultimatenature.html |
| `quaternius-crops` | Quaternius Ultimate Crops | asset-pack | CC0 | source / reference | https://quaternius.com/packs/ultimatecrops.html |
| `quaternius-farm` | Quaternius Farm Buildings | asset-pack | CC0 | source / reference | https://quaternius.com/packs/farmbuildings.html |
| `kenney-nature-kit` | Kenney Nature Kit | asset-pack | CC0 | source | https://kenney.nl/assets/nature-kit |
| `ambientcg` | ambientCG | asset-pack | CC0 | source | https://ambientcg.com/ |
| `megascans-fab` | Quixel Megascans on Fab | asset-pack | Fab Standard License: no standalone redistribution | avoid (cannot go into a free catalog) | https://www.fab.com/ |
| `speedtree` | SpeedTree | tool | commercial | reference only (look, parameter ideas) | https://store.speedtree.com/ |
| `weber-penn-1995` | Weber J., Penn J. Creation and rendering of realistic trees. SIGGRAPH 1995, 119-128 | paper | paper | port | https://doi.org/10.1145/218380.218427 |
| `runions-2007` | Runions A., Lane B., Prusinkiewicz P. Modeling trees with a space colonization algorithm. Eurographics Workshop on Natural Phenomena 2007, 63-70 | paper | paper | port | https://doi.org/10.2312/NPH/NPH07/063-070 |
| `palubicki-2009` | Palubicki W., Horel K., Longay S., Runions A., Lane B., Mech R., Prusinkiewicz P. Self-organizing tree models for image synthesis. ACM TOG 28(3), SIGGRAPH 2009 | paper | paper | port | https://doi.org/10.1145/1576246.1531364 |
| `abop-1990` | Prusinkiewicz P., Lindenmayer A. The Algorithmic Beauty of Plants. Springer 1990 | book | free PDF on algorithmicbotany.org (site unreachable from here: unverified) | port | https://doi.org/10.1007/978-1-4613-8476-2 |
| `fowler-1992` | Fowler D.R., Prusinkiewicz P., Battjes J. A collision-based model of spiral phyllotaxis. SIGGRAPH 1992, 361-368 | paper | paper | port | https://doi.org/10.1145/133994.134093 |
| `vogel-1979` | Vogel H. A better way to construct the sunflower head. Mathematical Biosciences 44, 1979, 179-189 | paper | paper | port | https://doi.org/10.1016/0025-5564(79)90080-4 |
| `ijiri-2005` | Ijiri T., Owada S., Okabe M., Igarashi T. Floral diagrams and inflorescences: interactive flower modeling using botanical structural constraints. ACM TOG 24(3), SIGGRAPH 2005 | paper | paper | port (as the parameter schema) | https://doi.org/10.1145/1073204.1073253 |
| `haedrich-2017` | Hädrich T., Benes B., Deussen O., Pirk S. Interactive modeling and authoring of climbing plants. Computer Graphics Forum 36(2), Eurographics 2017, 49-61 | paper | paper | reference | https://doi.org/10.1111/cgf.13106 |
| `halle-1978` | Hallé F., Oldeman R.A.A., Tomlinson P.B. Tropical Trees and Forests: An Architectural Analysis. Springer 1978 | book | book (copyright) | reference (one preset family per architecture model) | https://doi.org/10.1007/978-3-642-81190-6 |
| `deussen-1998` | Deussen O., Hanrahan P., Lintermann B., Mech R., Pharr M., Prusinkiewicz P. Realistic modeling and rendering of plant ecosystems. SIGGRAPH 1998, 275-286 | paper | paper | port | https://doi.org/10.1145/280814.280898 |
| `lane-2002` | Lane B., Prusinkiewicz P. Generating spatial distributions for multilevel models of plant communities. Graphics Interface 2002, 69-80 | paper | paper | port | https://doi.org/10.20380/GI2002.08 |
| `makowski-2019` | Makowski M., Hädrich T., Scheffczyk J., Michels D.L., Pirk S., Pałubicki W. Synthetic silviculture: multi-scale modeling of plant ecosystems. ACM TOG 38(4) 131, SIGGRAPH 2019 | paper | paper | reference (heavy; port a reduced form later) | https://doi.org/10.1145/3306346.3323039 |
| `van-muijden-2017` | van Muijden J. GPU-based run-time procedural placement in Horizon: Zero Dawn. GDC 2017 | paper | talk | port (method) | https://www.gdcvault.com/play/1024120/ |
| `wohllaib-2021` | Wohllaib E. Procedural grass in Ghost of Tsushima. GDC 2021 Advanced Graphics Summit | paper | talk | port (method) | https://gdcvault.com/play/1027214/ |
| `bbch-2018` | Meier U. (ed.) Growth stages of mono- and dicotyledonous plants, BBCH Monograph. Julius Kühn-Institut 2018 | spec | CC BY 4.0 | reference (stage parameter schema) | https://www.openagrar.de/servlets/MCRFileNodeServlet/openagrar_derivate_00016780/BBCH%20ENGLISCH_%20.pdf |
| `fao-2011` | FAO. Rural structures in the tropics: design and development. Rome 2011 (successor of Farm structures in tropical climates, 1986) | book | free to read; reuse non-commercial on request | reference (dimensions only) | https://www.fao.org/3/i2433e/i2433e00.htm |
| `tamu-ento-100` | Texas A&M AgriLife Extension. Beekeeping equipment: hive boxes (ENTO-100) | spec | extension publication | reference | https://extensionentomology.tamu.edu/wp-content/uploads/2021/01/Beekeeping-Equipment-Hive-Boxes-ENTO-100.pdf |
