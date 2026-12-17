# Procedural references: environment (terrain, rocks, water, shore, underwater, sky, stylised fx)

Checked 2026-12-17. Repos checked by cloning them (last commit, LICENSE file, tags); npm packages on registry.npmjs.org; papers on publisher/HAL/Crossref records. Machine-readable copy: `env.json`.

## Summary

1. Terrain: heightfield generator (FastNoiseLite, THREE.Terrain) + baked erosion (Mei 2007 pipe model, ported in MIT Webgl-Erosion; stream-power for mountain scale via Schott 2023's MIT code). Cliffs, arches, caves are SDF pieces meshed with Manifold.levelSet (Paris 2019/2021).
2. Rocks: no maintained JS rock library; write one seeded generator (gl-rock style displaced hull + scrape + bevel), settle piles/scree with Rapier, take hero rocks from Poly Haven (CC0).
3. Water is shader-first: three.js r187 ships Water/Water2/WaterMesh, SkyMesh and a webgpu_ocean example; several MIT TSL FFT oceans appeared in 2026 (threejs-water-free, web-ocean-3d) but are young single-author repos: port, don't depend. Meshes are basins, channels and beaches (Génevaux 2013, Dean equilibrium profile).
4. Sky/clouds: @takram/three-atmosphere + three-clouds (MIT; Bruneton + Nubis) are the best JS today but GLSL/WebGL only; Hillaire 2020 (MIT code) is the base for a TSL/WebGPU sky. Single clouds: baked volume or stylised metaball mesh.
5. Corals need simulation (accretive growth, DLA, space colonisation; no open coral library found). FX = three.quarks (MIT) particles + baked sims. Avoid GPL (A.N.T. Landscape, proc-rock) and unlicensed repos (FarazzShaikh clouds); Disney clouds are CC BY-SA.

### terrain — Terrain
Method: simulation (+ generator, graph); heightfield (noise + erosion) is the base; 3D features (overhangs, caves, arches) as SDF/implicit pieces on top.
Signature/hard parts: erosion is slow on CPU (needs GPU or bake), seamless tiles, overhangs need volume not heightfield, LOD.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Galin et al., A Review of Digital Terrain Modeling, CGF 38(2), Eurographics STAR 2019 (`galin-2019`) | paper | n/a | - | paper 2019; no code | survey: noise, erosion, hydrology, features, authoring; map of the field | reference | https://hal.science/hal-02097510 |
| THREE.Terrain (three.terrain.js) (`three-terrain`) | library | MIT | JS (three.js) | npm 3.1.1 2026-08-27; commit 2026-12-17 | heightmap generators (Perlin, Simplex, DiamondSquare, Fault, Worley, Hill), filters, mesh scatter | wrap | https://github.com/IceCreamYou/THREE.Terrain |
| FastNoiseLite (`fastnoise-lite`) | library | MIT | JS/TS, GLSL, C, C#... | npm 1.1.1 2024-03-05; repo v1.1.1, commit 2026-06-21 | seeded OpenSimplex2/cellular/value noise, fractal, domain warp; same output CPU and GPU | wrap | https://github.com/Auburn/FastNoiseLite |
| Manifold (manifold-3d) (`manifold-3d`) | library | Apache-2.0 | C++ -> WASM, JS/TS | npm 4.0.0 2026-12-09; commit 2026-12-17 | booleans, Manifold.levelSet (SDF -> mesh), hull, smoothing; already in the threepipe stack | wrap | https://github.com/elalish/manifold |
| Blender A.N.T. Landscape extension (`ant-landscape`) | tool | GPL-2.0-or-later | Python (Blender 4.2+) | v0.2.0, repo updated 2025-03-09 | noise landscapes + simple erosion inside Blender | avoid | https://projects.blender.org/extensions/ant_landscape |

### ground — Ground forms
Method: generator (+ simulation); one heightfield/SDF generator per landform with seeds; erosion pass is a baked simulation step.
Signature/hard parts: eroded look (droplet vs pipe vs stream-power), material strata, tileable borders, overhangs.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| THREE.Terrain (three.terrain.js) (`three-terrain`) | library | MIT | JS (three.js) | npm 3.1.1 2026-08-27; commit 2026-12-17 | heightmap generators (Perlin, Simplex, DiamondSquare, Fault, Worley, Hill), filters, mesh scatter | wrap | https://github.com/IceCreamYou/THREE.Terrain |
| FastNoiseLite (`fastnoise-lite`) | library | MIT | JS/TS, GLSL, C, C#... | npm 1.1.1 2024-03-05; repo v1.1.1, commit 2026-06-21 | seeded OpenSimplex2/cellular/value noise, fractal, domain warp; same output CPU and GPU | wrap | https://github.com/Auburn/FastNoiseLite |
| Musgrave, Kolb, Mace, The Synthesis and Rendering of Eroded Fractal Terrains, SIGGRAPH 1989 (`musgrave-1989`) | paper | n/a | - | paper 1989; no official code | fBm/multifractal terrain, thermal + simple hydraulic erosion on a grid | port | https://doi.org/10.1145/74334.74337 |
| Mei, Decaudin, Hu, Fast Hydraulic Erosion Simulation and Visualization on GPU, Pacific Graphics 2007 (`mei-2007`) | paper | n/a | - | paper 2007; open ports (see webgl-erosion) | virtual-pipe shallow-water hydraulic erosion + sediment transport; GPU grid | port | https://inria.hal.science/inria-00402079 |
| LanLou123/Webgl-Erosion (`webgl-erosion`) | library | MIT | JS, WebGL | commit 2021-12-08, no releases (stale) | Mei-2007 pipe-model hydraulic + thermal erosion in WebGL shaders | port | https://github.com/LanLou123/Webgl-Erosion |
| Schott et al., Large-scale Terrain Authoring through Interactive Erosion Simulation, ACM TOG 42(5) 2023, doi 10.1145/3592787 (code: StreamPowerErosion) (`schott-2023`) | paper | code MIT | C++/GLSL compute | code commit 2026-09-17, no releases | GPU stream-power erosion; uplift painting; mountain ranges in seconds | port | https://github.com/H-Schott/StreamPowerErosion |
| Paris et al., Terrain Amplification with Implicit 3D Features, ACM TOG 38(5) 2019 (`paris-2019-amplification`) | paper | n/a | - | paper 2019; no code | SDF primitives on heightfields: cliffs, overhangs, arches, caves, karst | port | https://doi.org/10.1145/3342765 |
| Copernicus DEM GLO-30 (`copernicus-dem`) | dataset | free licence, attribution + disclaimer required; some tiles unreleased | GeoTIFF | 2024_1 release | real 30 m elevation worldwide: reference shapes for volcanoes, canyons, coasts | source | https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM |

Per-asset (where it differs from the group; refs are ids, full rows in the tables or `env.json`):

- **terrain-tile** — generator: world-space noise so tiles match at edges; GPU preview via TSL. Hard: seams, skirts between LODs. Refs: `three-terrain`, `fastnoise-lite`, `simplex-noise`, `three-tsl-terrain`.
- **hex-tile** — kit + generator: fixed hex footprint; edge-matched heights and biome variants. Hard: edge matching across 6 neighbours, rivers crossing edges. Refs: `redblob-hex`.
- **cliff** — generator + simulation: SDF strata + noise on a heightfield, optional erosion bake. Hard: overhangs and layered rock bands. Refs: `paris-2019-amplification`, `iq-sdf`, `manifold-3d`, `stava-2008`.
- **mountain** — simulation + generator: uplift + stream-power erosion gives real ridges and valleys. Hard: drainage that looks right; scale (km) vs asset size. Refs: `schott-2023`, `cordonnier-2016`, `tzathas-2024`, `seblague-erosion`.
- **volcano** — generator + simulation: cone profile by type (shield, strato, cinder) + caldera + erosion gullies. Hard: radial gullies, lava flow channels. Refs: `copernicus-dem`, `mei-2007`.
- **crater** — generator: radial profile from crater morphology (bowl, rim, central peak by size). Hard: ejecta blanket and rays. Refs: `melosh-1989`.
- **cave-entrance** — generator: SDF tunnel subtracted from a rock mass, meshed with levelSet. Hard: seam with terrain and with cave kits (bld tree). Refs: `manifold-3d`, `paris-2021-karst`, `iq-sdf`, `surface-nets`.
- **rock-arch** — generator: SDF arch primitive + noise + strata. Hard: believable thinning and layering. Refs: `peytavie-2009-arches`, `paris-2019-amplification`, `iq-sdf`.
- **canyon-wall** — generator + simulation: terraced strata (hard/soft layers) + erosion. Hard: layer colours, talus at foot. Refs: `stava-2008`, `iq-sdf`.
- **footpath** — generator: spline draped on terrain, carved + decal strip; route by cost field. Hard: conforming to terrain, edge blending. Refs: `galin-2010-roads`.

### rocks — Rocks
Method: generator (+ layout, source); single rocks are a seeded generator (convex hull / SDF + noise + scrape + bevel); piles are layouts; hero rocks from CC0 scans.
Signature/hard parts: faceted fracture look (not blobby), UVs + texture, LODs, physically plausible piles.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Erkaman/gl-rock (`gl-rock`) | library | MIT | JS (WebGL, stack.gl) | commit 2016-06-17 (stale) | noise-displaced sphere + 'scrape' flattening: convincing faceted rocks | port | https://github.com/Erkaman/gl-rock |
| Inigo Quilez articles (SDF primitives, smooth min, fbm, domain warping) (`iq-sdf`) | book | articles; snippet licence unverified | GLSL | site not opened from sandbox (unverified) | SDF maths for rocks, arches, clouds, stylised fx; ridged/erosion-like fbm | reference | https://iquilezles.org/articles/ |
| Manifold (manifold-3d) (`manifold-3d`) | library | Apache-2.0 | C++ -> WASM, JS/TS | npm 4.0.0 2026-12-09; commit 2026-12-17 | booleans, Manifold.levelSet (SDF -> mesh), hull, smoothing; already in the threepipe stack | wrap | https://github.com/elalish/manifold |
| Peytavie et al., Procedural Generation of Rock Piles using Aperiodic Tiling, CGF 28(7) 2009 (`peytavie-2009-rockpiles`) | paper | n/a | - | paper 2009; no code | rock piles without physics: aperiodic tiles + anisotropic Voronoi rocks | port | https://hal.science/hal-00463273 |
| Rapier (@dimforge/rapier3d) (`rapier`) | library | Apache-2.0 | Rust -> WASM, JS | npm 0.21.0 2026-09-25 | deterministic rigid-body settling for piles, scree, rubble, scattered debris | wrap | https://github.com/dimforge/rapier.js |
| Poly Haven (scanned rocks, logs, HDRIs, textures) (`polyhaven`) | asset-pack | CC0 | glTF/Blend/EXR | living library | photoscanned rocks, boulders, roots, logs, ground textures, sky HDRIs | source | https://polyhaven.com/license |
| three-low-poly (`three-low-poly`) | library | ISC | JS (three.js) | npm 1.2.7 2026-10-13 | low-poly prop generators incl. MossyRocks | reference | https://github.com/jasonsturges/three-low-poly |
| acfaruk/proc-rock (`proc-rock`) | tool | GPL-3.0 | C++ | tag thesis-hand-in, commit 2022-05-27 | procedural rock pipeline with texture baking | avoid | https://github.com/acfaruk/proc-rock |

Per-asset (where it differs from the group; refs are ids, full rows in the tables or `env.json`):

- **rock-cluster** — layout + simulation: place boulders, settle with physics. Hard: interpenetration, contact shadows. Refs: `rapier`, `peytavie-2009-rockpiles`.
- **pebbles** — layout + simulation: instanced tiny rocks settled on ground. Hard: instance count, LOD to texture. Refs: `rapier`, `three-surface-sampler`.
- **scree** — layout + simulation: talus slope at angle of repose, size grading downhill. Refs: `peytavie-2009-rockpiles`, `rapier`.
- **rubble-heap** — layout + simulation: fractured blocks (Manifold split) dropped and settled. Refs: `rapier`, `manifold-3d`.
- **stone-slab** — generator: Voronoi-cut flat slab, bevel, noise. Refs: `d3-delaunay`, `manifold-3d`.
- **crystal-cluster** — generator: hexagonal/other prisms as convex hulls on a rock base; habit presets. Hard: no good open reference library found; habit presets made by hand. Refs: `manifold-3d`.
- **stalagmite** — generator: profile from drip-rate growth law, lathe + noise. Refs: `romanov-2008`.

### ground-details — Ground details
Method: layout (+ generator, source); mostly scatter of small parts on terrain; logs/stumps reuse the tree generator; textures from CC0.
Signature/hard parts: contact with ground (decals, settle), instance counts, matching terrain material.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| three.js MeshSurfaceSampler (`three-surface-sampler`) | library | MIT | JS (three.js) | r187, 2026-12 | weighted random points on meshes for scatter | wrap | https://github.com/mrdoob/three.js/blob/dev/examples/jsm/math/MeshSurfaceSampler.js |
| THREE.Terrain (three.terrain.js) (`three-terrain`) | library | MIT | JS (three.js) | npm 3.1.1 2026-08-27; commit 2026-12-17 | heightmap generators (Perlin, Simplex, DiamondSquare, Fault, Worley, Hill), filters, mesh scatter | wrap | https://github.com/IceCreamYou/THREE.Terrain |
| EZ-Tree (@dgreenheck/ez-tree) (`ez-tree`) | library | MIT | JS (three.js) | npm 1.1.0 2026-01-15; commit 2026-07-16 | parametric trees: reuse trunk/branch generator for logs, stumps, branch piles | wrap | https://github.com/dgreenheck/ez-tree |
| Rapier (@dimforge/rapier3d) (`rapier`) | library | Apache-2.0 | Rust -> WASM, JS | npm 0.21.0 2026-09-25 | deterministic rigid-body settling for piles, scree, rubble, scattered debris | wrap | https://github.com/dimforge/rapier.js |
| Poly Haven (scanned rocks, logs, HDRIs, textures) (`polyhaven`) | asset-pack | CC0 | glTF/Blend/EXR | living library | photoscanned rocks, boulders, roots, logs, ground textures, sky HDRIs | source | https://polyhaven.com/license |
| ambientCG (`ambientcg`) | asset-pack | CC0 | PBR textures | living library | rock, sand, snow, mud, ice, lava PBR textures for generated meshes | source | https://docs.ambientcg.com/license/ |
| Fearing, Computer Modelling of Fallen Snow, SIGGRAPH 2000 (`fearing-2000`) | paper | n/a | - | paper 2000; no code | snow accumulation by occlusion + wind redistribution, drifts and cornices | reference | https://doi.org/10.1145/344779.344809 |

Per-asset (where it differs from the group; refs are ids, full rows in the tables or `env.json`):

- **leaf-litter** — layout + shader: instanced leaf cards + ground decal blend. Refs: `three-surface-sampler`, `polyhaven`.
- **fallen-log** — generator: tree trunk generator, broken ends, moss. Refs: `ez-tree`.
- **tree-stump** — generator: trunk base + roots from tree generator, cut or broken top. Refs: `ez-tree`.
- **puddle** — shader + generator: flat shape generator + wet/ripple shader. Refs: `three-gpgpu-water`.
- **snow-drift** — simulation + generator: accumulation by exposure + wind redistribution, or parametric drift. Refs: `fearing-2000`.

### water — Water
Method: shader (+ generator); water surfaces are runtime shaders; the mesh assets are the containers (banks, channels, basins) and splash/foam meshes.
Signature/hard parts: matching water to terrain (shore line, depth), flow direction, WebGPU vs WebGL paths.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Tessendorf, Simulating Ocean Water, SIGGRAPH 2001 course notes (`tessendorf-2001`) | paper | n/a | - | 2001 (URL: 2004 revision of the notes); many open ports | FFT ocean: Phillips spectrum, choppy displacement, normals | port | https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf |
| three.js Water / Water2 / WaterMesh addons + webgpu_ocean example (`three-water`) | library | MIT | JS (three.js r187, WebGL + TSL) | r187, 2026-12 | planar reflective water, flow-map water (Water2), TSL WaterMesh with SkyMesh | wrap | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/objects |

### water-bodies — Water bodies
Method: shader (+ generator); surface = shader (FFT/Gerstner/flow-map); basin/channel = generator carving the terrain.
Signature/hard parts: FFT needs GPU compute (WebGPU) with WebGL2 fallback; flow maps; foam; depth colour.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| three.js Water / Water2 / WaterMesh addons + webgpu_ocean example (`three-water`) | library | MIT | JS (three.js r187, WebGL + TSL) | r187, 2026-12 | planar reflective water, flow-map water (Water2), TSL WaterMesh with SkyMesh | wrap | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/objects |
| baditaflorin/threejs-water-free (`threejs-water-free`) | library | MIT | JS (three.js TSL, WebGPU + WebGL2 fallback) | commit 2026-06-04, no releases | FFT ocean, JONSWAP, cascades, foam, buoyancy, underwater | port | https://github.com/baditaflorin/threejs-water-free |
| 2600th/web-ocean-3d (`web-ocean-3d`) | library | MIT | JS (three.js TSL, WebGPU + WebGL2 fallback) | commit 2026-11-20, no releases | FFT ocean, shore break, foam, caustics, wakes, island, volumetric sky | port | https://github.com/2600th/web-ocean-3d |
| Tessendorf, Simulating Ocean Water, SIGGRAPH 2001 course notes (`tessendorf-2001`) | paper | n/a | - | 2001 (URL: 2004 revision of the notes); many open ports | FFT ocean: Phillips spectrum, choppy displacement, normals | port | https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf |
| Horvath, Empirical Directional Wave Spectra for Computer Graphics, DigiPro 2015 (`horvath-2015`) | paper | n/a | - | 2015; used by most modern ports | JONSWAP/TMA spectra, directional spreading, shallow-water attenuation | port | https://doi.org/10.1145/2791261.2791267 |
| Finch, Effective Water Simulation from Physical Models, GPU Gems ch.1, 2004 (`finch-2004`) | book | free online | - | 2004 | Gerstner/sum-of-sines waves; cheap fallback for ponds, lakes, low-end | port | https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models |
| Vlachos, Water Flow in Portal 2, SIGGRAPH 2010 Advances in Real-Time Rendering (`vlachos-2010`) | paper | n/a | - | 2010 talk (page not opened from sandbox) | flow maps: rivers and waterfalls that follow a painted/derived flow field | port | https://advances.realtimerendering.com/s2010/index.html |
| jbouny/ocean (`jbouny-ocean`) | library | MIT | JS (old three.js) | commit 2015-09-30 (dead) | early three.js FFT ocean; outdated API | avoid | https://github.com/jbouny/ocean |

Per-asset (where it differs from the group; refs are ids, full rows in the tables or `env.json`):

- **water-surface** — shader: FFT ocean cascades or Gerstner sum for small water. Refs: `threejs-water-free`, `gasgiant-fft-ocean`, `horvath-2015`.
- **river-segment** — generator + shader: spline channel carved into terrain + flow-map water. Hard: joins between segments, banks. Refs: `genevaux-2013`, `vlachos-2010`, `mapgen4`.
- **waterfall** — generator + shader: lip + plunge pool mesh, scrolling sheet shader + mist particles. Refs: `vlachos-2010`, `three-quarks`.
- **pond** — generator + shader: basin generator + planar water + ripples. Refs: `three-water`, `three-gpgpu-water`.
- **hot-spring** — generator + shader: terraced basins (travertine) + steam particles. Hard: no good reference for travertine terraces found. Refs: `three-quarks`.
- **geyser** — shader + generator: sinter mound mesh + animated jet particles. Refs: `three-quarks`.
- **ice-floe** — generator: Voronoi-cut slabs, bevel, snow cap. Refs: `d3-delaunay`, `manifold-3d`.

### shore — Shore
Method: generator (+ layout); beach/cliff profiles are generators across a shoreline curve; pools and rocks are layouts.
Signature/hard parts: wave break and foam at the waterline, wet sand band, cliff undercut.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Dean, Dalrymple, Coastal Processes with Engineering Applications, ch. Equilibrium Beach Profiles, Cambridge UP 2001 (`dean-2001`) | book | n/a | - | book 2001 (Dean 1991 J. Coastal Res. is the original paper) | beach depth profile h = A*y^(2/3) by sand grain size; berm, bar | port | https://doi.org/10.1017/CBO9780511754500.008 |
| 2600th/web-ocean-3d (`web-ocean-3d`) | library | MIT | JS (three.js TSL, WebGPU + WebGL2 fallback) | commit 2026-11-20, no releases | FFT ocean, shore break, foam, caustics, wakes, island, volumetric sky | port | https://github.com/2600th/web-ocean-3d |
| Paris et al., Terrain Amplification with Implicit 3D Features, ACM TOG 38(5) 2019 (`paris-2019-amplification`) | paper | n/a | - | paper 2019; no code | SDF primitives on heightfields: cliffs, overhangs, arches, caves, karst | port | https://doi.org/10.1145/3342765 |
| Peytavie et al., Procedural Generation of Rock Piles using Aperiodic Tiling, CGF 28(7) 2009 (`peytavie-2009-rockpiles`) | paper | n/a | - | paper 2009; no code | rock piles without physics: aperiodic tiles + anisotropic Voronoi rocks | port | https://hal.science/hal-00463273 |
| Poly Haven (scanned rocks, logs, HDRIs, textures) (`polyhaven`) | asset-pack | CC0 | glTF/Blend/EXR | living library | photoscanned rocks, boulders, roots, logs, ground textures, sky HDRIs | source | https://polyhaven.com/license |

Per-asset (where it differs from the group; refs are ids, full rows in the tables or `env.json`):

- **beach-segment** — generator: equilibrium profile h = A*y^(2/3) along a curve + berm. Refs: `dean-2001`, `paris-2019-desert`.
- **tide-pool** — layout + shader: rock basin + still water shader + shells. Refs: `peytavie-2009-rockpiles`, `three-water`.

### underwater — Underwater
Method: simulation (+ generator, layout); corals grow by simulation (accretive, DLA, space colonisation) and bake; reefs are layouts.
Signature/hard parts: polycount of grown forms, LOD, sway animation (shader), caustics.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Merks, Hoekstra, Kaandorp, Sloot, 3D radiate accretive growth model of corals (Springer LNCS, 2002) (`merks-2002`) | paper | n/a | - | 2002; no public code | coral growth on a triangle mesh: local nutrient flux sets layer thickness; branching emerges | port | https://rd.springer.com/content/pdf/10.1007/3-540-46043-8_8.pdf |
| Chindapol, Kaandorp et al., Modelling growth and form of the scleractinian coral Pocillopora verrucosa and the influence of hydrodynamics, PLoS Comput Biol 2013 (`kaandorp-2013`) | paper | CC BY (open access) | - | 2013 | flow-direction effects on branching coral form | reference | https://pmc.ncbi.nlm.nih.gov/articles/PMC3542083 |
| Runions, Lane, Prusinkiewicz, Modeling Trees with a Space Colonization Algorithm, NPH 2007 (`runions-2007`) | paper | n/a | - | 2007; many open ports (page not opened from sandbox) | space colonisation: branching corals, sea fans, vent chimneys | port | http://algorithmicbotany.org/papers/colonization.egwnp2007.html |
| Witten, Sander, Diffusion-Limited Aggregation, Phys. Rev. Lett. 47(19) 1981 (`witten-sander-1981`) | paper | n/a | - | 1981 | DLA: brain/plate coral, mineral dendrites, frost | port | https://doi.org/10.1103/PhysRevLett.47.1400 |
| Abela, Liapis, Yannakakis, A constructive approach for the generation of underwater environments (Coralize), PCG workshop c. 2015 (`coralize-2015`) | paper | n/a | - | c. 2015 (year unverified); code not found | L-system stony corals, venation soft corals, sponges; reef layout | reference | https://antoniosliapis.com/papers/a_constructive_approach_for_the_generation_of_underwater_environments.pdf |
| Fowler, Meinhardt, Prusinkiewicz, Modeling Seashells, SIGGRAPH 1992 (`fowler-1992-seashells`) | paper | n/a | - | 1992; no code | shell surface from a generating curve swept on a helico-spiral + pigment patterns | port | https://doi.org/10.1145/133994.134096 |
| three.quarks (`three-quarks`) | library | MIT | JS (three.js) | npm 0.18.0 2026-11-17 | particle/VFX system with editor: smoke, fire, explosions, splashes, trails | wrap | https://github.com/Alchemist0823/three.quarks |

Per-asset (where it differs from the group; refs are ids, full rows in the tables or `env.json`):

- **coral** — simulation + generator: accretive growth / DLA / space colonisation per species preset; bake. Refs: `merks-2002`, `witten-sander-1981`, `runions-2007`, `coralize-2015`.
- **sea-anemone** — generator + shader: column + radial tentacle ring; vertex-shader sway. Refs: `coralize-2015`.
- **shell-scatter** — layout + generator: shell generator (helico-spiral sweep) + scatter. Refs: `fowler-1992-seashells`, `three-surface-sampler`.
- **shipwreck** — one-off + source: from a ship model (prp tree) + Manifold damage cuts + debris layout. Refs: `manifold-3d`, `polyhaven`.
- **hydrothermal-vent** — generator + shader: stacked chimney growth + black-smoke particles. Hard: no CG reference found. Refs: `runions-2007`, `three-quarks`.
- **seabed-rock** — generator: reuse rocks generator with sediment/encrustation material. Refs: `gl-rock`.

### sky-fx — Sky and effects
Method: shader (+ generator); sky, clouds and fire are runtime shaders/volumes; stylised mesh versions are generators.
Signature/hard parts: WebGL vs WebGPU, cost of raymarching on mobile, baking volumes to meshes/flipbooks.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| @takram/three-atmosphere (three-geospatial) (`takram-atmosphere`) | library | MIT | JS (three.js, GLSL; WebGPU planned) | npm 0.19.1 2026-05-06; repo commit 2026-05-27 | Bruneton precomputed atmosphere, sun/moon/stars, aerial perspective for three.js | wrap | https://github.com/takram-design-engineering/three-geospatial |
| three.quarks (`three-quarks`) | library | MIT | JS (three.js) | npm 0.18.0 2026-11-17 | particle/VFX system with editor: smoke, fire, explosions, splashes, trails | wrap | https://github.com/Alchemist0823/three.quarks |

### sky — Sky
Method: shader; physically based sky is a shader with sun angle/turbidity params; no mesh.
Signature/hard parts: multiple scattering, twilight, aerial perspective; WebGPU/TSL port of LUT skies.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| three.js Sky / SkyMesh addons (Preetham) (`three-sky`) | library | MIT | JS (three.js r187, WebGL + TSL) | r187, 2026-12 | analytic daylight sky dome with sun disc; cheap default | wrap | https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/SkyMesh.js |
| @takram/three-atmosphere (three-geospatial) (`takram-atmosphere`) | library | MIT | JS (three.js, GLSL; WebGPU planned) | npm 0.19.1 2026-05-06; repo commit 2026-05-27 | Bruneton precomputed atmosphere, sun/moon/stars, aerial perspective for three.js | wrap | https://github.com/takram-design-engineering/three-geospatial |
| Hillaire, A Scalable and Production Ready Sky and Atmosphere Rendering Technique, CGF 39(4) EGSR 2020 (`hillaire-2020`) | paper | code MIT | C++/HLSL | code commit 2022-09-11 | per-frame LUT sky (no heavy precompute), aerial perspective; ideal for TSL port | port | https://github.com/sebh/UnrealEngineSkyAtmosphere |
| Bruneton, Neyret, Precomputed Atmospheric Scattering, CGF 27(4) 2008 (2017 code) (`bruneton-2008`) | paper | code BSD-3-Clause | C++/GLSL | code commit 2025-10-05 | multiple-scattering atmosphere LUTs; ground to space; basis of takram atmosphere | reference | https://github.com/ebruneton/precomputed_atmospheric_scattering |
| Hošek, Wilkie, An Analytic Model for Full Spectral Sky-Dome Radiance, ACM TOG 31(4) 2012 (`hosek-wilkie-2012`) | paper | code BSD-3-Clause (per downstream copies) | C | 2012-2013 code | better sunset/turbid skies than Preetham; small coefficient tables | port | https://cgg.mff.cuni.cz/projects/SkylightModelling/ |
| Wilkie et al., A Fitted Radiance and Attenuation Model for Realistic Atmospheres (Prague Sky Model), ACM TOG 40(4) 2021 (`prague-sky-2021`) | paper | code Apache-2.0 | C++17 | code commit 2023-08-27 | altitude-aware sky radiance + attenuation incl. twilight; large data file | reference | https://github.com/PetrVevoda/pragueskymodel |
| Preetham, Shirley, Smits, A Practical Analytic Model for Daylight, SIGGRAPH 1999 (`preetham-1999`) | paper | n/a | - | 1999; ported in three.js Sky | analytic clear-sky radiance from turbidity + sun angle | reference | https://doi.org/10.1145/311535.311545 |
| Sadeghi et al., Physically-based Simulation of Rainbows, ACM TOG 31(1) 2012 (`sadeghi-2012`) | paper | n/a | - | paper 2012; no code | rainbow colour vs angle incl. supernumeraries; bake to 1D LUT for a shader | reference | https://cs.dartmouth.edu/wjarosz/publications/sadeghi11physically.html |

Per-asset (where it differs from the group; refs are ids, full rows in the tables or `env.json`):

- **cloud** — shader + generator: sky clouds as raymarched layer; single clouds as baked 3D texture volume or stylised mesh (metaballs -> levelSet). Hard: mobile cost; stylised mesh clouds need smooth union. Refs: `takram-clouds`, `schneider-2015`, `three-volume-cloud`, `disney-clouds`, `manifold-3d`, `three-marching-cubes`, `farazz-clouds`.
- **rainbow** — shader: arc mesh/screen shader using a rainbow colour LUT. Refs: `sadeghi-2012`.

### stylized-fx — Stylized effects
Method: shader (+ generator, simulation); particles + shader for runtime; stylised mesh shapes are generators; heavy volumes baked from a fluid sim to flipbooks.
Signature/hard parts: readable silhouettes, looping, bake size, cost.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| three.quarks (`three-quarks`) | library | MIT | JS (three.js) | npm 0.18.0 2026-11-17 | particle/VFX system with editor: smoke, fire, explosions, splashes, trails | wrap | https://github.com/Alchemist0823/three.quarks |
| three-nebula (`three-nebula`) | library | MIT | JS (three.js) | npm 13.3.0 2026-09-19 | JSON-described particle systems; editor; alternative to quarks | reference | https://github.com/creativelifeform/three-nebula |
| three.js webgpu_volume_fire example (`three-volume-fire`) | tool | MIT | JS (three.js TSL) | r187, 2026-12 | volumetric fire sim with curl noise in TSL | reference | https://github.com/mrdoob/three.js/blob/dev/examples/webgpu_volume_fire.html |
| Stam, Stable Fluids, SIGGRAPH 1999 (`stam-1999`) | paper | n/a | - | 1999; many open ports | unconditionally stable smoke/fire grid solver for baking flipbooks/VDB | port | https://doi.org/10.1145/311535.311548 |
| JangaFX free EmberGen VDB simulations (`jangafx-vdb`) | asset-pack | CC0 (per ASWF list; primary unverified) | OpenVDB | unverified | fire, smoke, explosion volumes for reference or flipbook baking | source | https://lf-aswf.atlassian.net/wiki/spaces/DPEL/pages/11436337/Links+to+Open+Assets |
| Inigo Quilez articles (SDF primitives, smooth min, fbm, domain warping) (`iq-sdf`) | book | articles; snippet licence unverified | GLSL | site not opened from sandbox (unverified) | SDF maths for rocks, arches, clouds, stylised fx; ridged/erosion-like fbm | reference | https://iquilezles.org/articles/ |
| Kim, Lin, Physically Based Animation and Rendering of Lightning, Pacific Graphics 2004 (`kim-lin-2004`) | paper | n/a | - | 2004; no code | dielectric breakdown model: natural branching bolts | port | https://gamma.cs.unc.edu/LIGHTNING/ |

Per-asset (where it differs from the group; refs are ids, full rows in the tables or `env.json`):

- **lightning** — generator + shader: branching bolt as line/tube mesh (DBM or random walk) + glow shader. Refs: `kim-lin-2004`, `reed-wyvill-1994`.
- **explosion** — simulation + shader: bake smoke/fire sim to flipbook or VDB; stylised: noise-displaced spheres. Refs: `stam-1999`, `jangafx-vdb`, `three-quarks`.
- **splash** — generator + shader: crown/sheet mesh + droplet particles. Refs: `three-quarks`.

## Shader vs mesh

- Shader only (no mesh asset; ship a runtime shader/volume with params): water-surface, rainbow, sky-disc.
- Mesh + shader (mesh shell or particles, look comes from a shader): leaf-litter, puddle, river-segment, waterfall, pond, hot-spring, geyser, tide-pool, sea-anemone, hydrothermal-vent, cloud, smoke-puff, fire-mesh, explosion, splash, lightning.
- Mesh (baked GLB + runtime generator): terrain-tile, hex-tile, cliff, hill, mountain, volcano, crater, cave-entrance, rock-arch, canyon-wall, footpath, boulder, rock-cluster, pebbles, stone-slab, rock-pillar, crystal-cluster, ore-node, meteorite, stalagmite, rubble-heap, scree, fallen-log, tree-stump, branch-pile, snow-drift, mound, bone-scatter, ice-floe, beach-segment, sea-cliff, shoreline-rocks, coral, seabed-rock, shell-scatter, shipwreck.

## New scene-scale assets

Not in any tree file. `uses` lists ids from tree-env.txt; vegetation, buildings and props from other trees are added at merge.

- `mountain-range` — Mountain range — simulation + layout — refs: `schott-2023`, `cordonnier-2016`, `copernicus-dem`. uplift map + stream-power erosion; place rocks, scree, snow by slope/altitude. Uses: mountain, cliff, scree, boulder, snow-drift. Variants: alpine, fold-belt, volcanic-arc, desert-range.
- `island` — Island — layout + simulation — refs: `mapgen4`, `web-ocean-3d`, `dean-2001`. island mask -> eroded heightfield, beaches by profile, ocean shader around. Uses: beach-segment, sea-cliff, mountain, shoreline-rocks, water-surface. Variants: tropical, volcanic, atoll, rocky-northern.
- `archipelago` — Archipelago — layout — refs: `mapgen4`. many islands from one noise mask over the ocean. Uses: beach-segment, sea-cliff, water-surface, shoreline-rocks. Variants: tropical, fjord-skerries.
- `ocean` — Ocean — shader — refs: `tessendorf-2001`, `horvath-2015`, `threejs-water-free`. FFT ocean + sky + clouds preset; weather drives wind speed. Uses: water-surface, cloud, sky-disc, ice-floe. Variants: calm, breeze, storm, polar.
- `coastline` — Coastline — layout + generator — refs: `dean-2001`, `web-ocean-3d`. shoreline curve -> beach/cliff segments, pools and rocks along it. Uses: beach-segment, sea-cliff, tide-pool, shoreline-rocks, water-surface. Variants: sandy, rocky, cliffs, mangrove-shore.
- `river-valley` — River valley — simulation + layout — refs: `genevaux-2013`, `mapgen4`, `mei-2007`. river network first, then valley terrain; banks, rocks, logs. Uses: river-segment, waterfall, terrain-tile, boulder, fallen-log. Variants: v-valley, meandering, delta, gorge.
- `desert-dunes` — Desert dunes — simulation — refs: `paris-2019-desert`. aeolian sand sim on a heightfield; rocks and bones scattered. Uses: terrain-tile, rock-pillar, bone-scatter. Variants: barchan, linear, star, erg.
- `canyon` — Canyon — simulation + generator — refs: `stava-2008`, `schott-2023`. layered strata + erosion, river at the bottom. Uses: canyon-wall, rock-arch, rock-pillar, river-segment, scree. Variants: slot, mesa, grand.
- `cave-system` — Cave system — generator + kit — refs: `paris-2021-karst`, `manifold-3d`. karst graph -> SDF conduits -> levelSet mesh; formations placed by rules. Uses: cave-entrance, stalagmite, crystal-cluster, ore-node, puddle, pond. Variants: karst, lava-tube, crystal-cave, mine.
- `karst-towers` — Karst tower landscape — simulation + generator — refs: `paris-2021-karst`, `paris-2019-amplification`. tower karst pillars + caves + river. Uses: rock-pillar, cave-entrance, river-segment. Variants: guilin, ha-long-sea.
- `coral-reef` — Coral reef — layout + simulation — refs: `merks-2002`, `coralize-2015`. grown corals placed by depth/light rules, sand channels, fish later. Uses: coral, sea-anemone, seabed-rock, shell-scatter, shipwreck. Variants: fringing, atoll-lagoon, deep-wall.
- `deep-sea-floor` — Deep sea floor — layout — refs: `coralize-2015`. abyssal plain heightfield, vents, wreck, sparse life. Uses: hydrothermal-vent, seabed-rock, shipwreck. Variants: abyssal-plain, vent-field.
- `volcanic-landscape` — Volcanic landscape — layout + simulation — refs: `copernicus-dem`, `three-quarks`. volcano + lava fields + springs and steam. Uses: volcano, crater, hot-spring, geyser, smoke-puff, rock-pillar. Variants: active, dormant, geothermal.
- `glacier-valley` — Glacier valley — simulation + layout — refs: `schott-2023`, `fearing-2000`. U-shaped valley, moraine scree, ice, snow. Uses: mountain, ice-floe, snow-drift, scree, boulder. Variants: alpine, polar.
- `polar-sea` — Polar sea — layout + shader — refs: `d3-delaunay`, `threejs-water-free`. pack ice floes on an ocean shader, snowy cliffs. Uses: ice-floe, snow-drift, water-surface, sea-cliff. Variants: pack-ice, icebergs.
- `lake` — Lake — layout + shader — refs: `three-water`. basin in terrain, shoreline beach/rocks, calm water. Uses: water-surface, beach-segment, shoreline-rocks, fallen-log. Variants: alpine, lowland, crater-lake.
- `swamp` — Swamp — layout + shader — refs: `three-water`, `three-terrain`. low wet terrain, many puddles/ponds, logs, stumps, murky water. Uses: pond, puddle, fallen-log, tree-stump, leaf-litter. Variants: bayou, peat-bog.
- `hex-map` — Hex map — kit + layout — refs: `redblob-hex`, `azgaar-fmg`. hex tiles with biome and height, rivers across edges. Uses: hex-tile. Variants: lowpoly, realistic.
- `biome-world` — Biome world — layout + simulation — refs: `azgaar-fmg`, `mapgen4`. climate (temperature, rain) -> biome per cell -> scatter assets from other trees. Uses: terrain-tile, mountain, river-segment, water-surface. Variants: earth-like, fantasy, alien.
- `sky-weather` — Sky and weather — shader — refs: `takram-atmosphere`, `takram-clouds`, `three-compute-weather`. atmosphere + cloud layer + rain/snow particles + lightning; time of day. Uses: cloud, rainbow, sky-disc, lightning. Variants: clear, overcast, storm, rain, snow, fog, sunset, night.

## Eras and cultures

Not applicable to terrain, water and sky (no eras or cultures). Consistent style sets here come from two axes instead:
- Biome/climate presets (temperature x rainfall, as in Azgaar FMG's biome table): picks rock colours, snow line, vegetation scatter, water colour.
- Art-style presets shared by every generator: realistic (PBR, CC0 textures), low-poly (flat shading, fewer segments), toon (stepped colour ramps). A scene-scale asset should pass one style id to all generators it calls.

## Refs used only in per-asset lines or scenes

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| simplex-noise.js (`simplex-noise`) | library | MIT | JS/TS | npm 4.0.3 2024-07-26 | seeded 2D-4D simplex noise, tree-shakable | wrap | https://github.com/jwagner/simplex-noise.js |
| three.js webgpu_tsl_procedural_terrain example (`three-tsl-terrain`) | tool | MIT | JS (three.js r187, TSL) | r187, 2026-12 | GPU (TSL) noise terrain displacement + material; runtime preview path | reference | https://github.com/mrdoob/three.js/blob/dev/examples/webgpu_tsl_procedural_terrain.html |
| Št'ava, Beneš, Brisbin, Křivánek, Interactive Terrain Modeling Using Hydraulic Erosion, SCA 2008 (`stava-2008`) | paper | n/a | - | paper 2008; no code | interactive GPU erosion with layered materials (strata, canyons, cliffs) | reference | https://www.cs.purdue.edu/cgvlab/www/resources/papers/Stava-2008-Interactive_Terrain_Modeling_Using_Hydraulic_Erosion.pdf |
| Cordonnier et al., Large Scale Terrain Generation from Tectonic Uplift and Fluvial Erosion, CGF 35(2) 2016 (`cordonnier-2016`) | paper | n/a | - | paper 2016; no code found | stream-power law mountain ranges with drainage networks from uplift maps | port | https://hal.science/hal-01262376 |
| Tzathas, Gailleton, Steer, Cordonnier, Physically-based Analytical Erosion for fast Terrain Generation, CGF 43(2) 2024 (`tzathas-2024`) | paper | n/a | - | paper 2024; no code found | analytic stream-power solution: eroded terrain without time stepping | reference | https://doi.org/10.1111/cgf.15033 |
| Sebastian Lague, Hydraulic-Erosion (`seblague-erosion`) | library | MIT | C# (Unity) | commit 2024-01-04, no releases | droplet (particle) erosion; tiny, easy to port to JS/Node | port | https://github.com/SebLague/Hydraulic-Erosion |
| Red Blob Games, Hexagonal Grids (`redblob-hex`) | book | web guide (no code licence needed) | - | living page | hex coordinates, neighbours, rings, corners, tiling maths | reference | https://www.redblobgames.com/grids/hexagons/ |
| Galin, Peytavie, Maréchal, Guérin, Procedural Generation of Roads, CGF 29(2) 2010 (`galin-2010-roads`) | paper | n/a | - | paper 2010; no code | anisotropic shortest path over terrain cost; road/path carving | port | https://doi.org/10.1111/j.1467-8659.2009.01612.x |
| Peytavie, Galin, Grosjean, Mérillou, Arches: a Framework for Modeling Complex Terrains, CGF 28(2) 2009 (`peytavie-2009-arches`) | paper | n/a | - | paper 2009; no code | volumetric material layers + implicit surface: overhangs, arches, caves | reference | https://perso.liris.cnrs.fr/egalin/Articles/2009-arches.pdf |
| Paris et al., Synthesizing Geologically Coherent Cave Networks, CGF 40(7) 2021 (code: Karst-Synthesis) (`paris-2021-karst`) | paper | code MIT | C++ | code commit 2022-07-07 (partial: no implicit surface step) | karst cave graphs from inlets/outlets/fractures; SDF conduit geometry | port | https://github.com/aparis69/Karst-Synthesis |
| Paris et al., Desertscape Simulation, CGF 38(7) 2019 (code: Desertscapes-Simulation) (`paris-2019-desert`) | paper | code MIT | C++ | code commit 2022-08-11; replicability stamp | aeolian sand transport: barchan, linear, star dunes, nabkha, yardangs | port | https://github.com/aparis69/Desertscapes-Simulation |
| Melosh, Impact Cratering: A Geologic Process, Oxford Univ. Press 1989 (`melosh-1989`) | book | n/a | - | book 1989 (URL is a review record) | crater morphology: simple vs complex craters, depth/diameter ratios, rims, ejecta | reference | https://doi.org/10.1086/629363 |
| three.js MarchingCubes addon (`three-marching-cubes`) | library | MIT | JS (three.js) | r187, 2026-12 | metaball field polygonisation; fast previews of blobs | reference | https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/MarchingCubes.js |
| mikolalysenko/surface-nets + isosurface (`surface-nets`) | library | MIT | JS | npm 1.0.2 2014 / 1.0.0 2014 (stale) | naive surface nets, marching cubes/tetrahedra on grids | port | https://github.com/mikolalysenko/surface-nets |
| d3-delaunay (`d3-delaunay`) | library | ISC | JS | npm 6.0.6 2026-11-03 | fast 2D Delaunay/Voronoi: ice floes, slabs, cracked ground, scatter cells | wrap | https://github.com/d3/d3-delaunay |
| Romanov, Kaufmann, Dreybrodt, Modeling stalagmite growth by first principles of chemistry and physics of calcite precipitation, Geochim. Cosmochim. Acta 72(2) 2008 (`romanov-2008`) | paper | n/a | - | paper 2008; no code | stalagmite profile from drip rate: equilibrium radius, candle/cone shapes | port | https://ojs.zrc-sazu.si/carsologica/article/view/145 |
| three.js webgl_gpgpu_water / webgpu_compute_water examples (`three-gpgpu-water`) | tool | MIT | JS (three.js) | r187, 2026-12 | interactive heightfield ripples for ponds, puddles, pools | reference | https://github.com/mrdoob/three.js/blob/dev/examples/webgpu_compute_water.html |
| gasgiant/FFT-Ocean (`gasgiant-fft-ocean`) | library | MIT | C# (Unity, compute) | commit 2022-07-07 | well-documented cascaded FFT ocean with JONSWAP; clean port reference | reference | https://github.com/gasgiant/FFT-Ocean |
| Génevaux, Galin, Guérin, Peytavie, Beneš, Terrain Generation Using Procedural Models Based on Hydrology, ACM TOG 32(4) 2013 (`genevaux-2013`) | paper | n/a | - | paper 2013; no official code | river network first, then terrain from river geometry; valleys, deltas | port | https://www.cs.purdue.edu/homes/bbenes/papers/Genevaux13ToG.pdf |
| Red Blob Games mapgen4 (`mapgen4`) | library | Apache-2.0 | JS (WebGL) | commit 2026-12-08, no releases | paintable elevation, wind/rain, rivers on a dual mesh; fast map-scale | port | https://github.com/redblobgames/mapgen4 |
| @takram/three-clouds (three-geospatial) (`takram-clouds`) | library | MIT | JS (three.js, GLSL only; no WebGPU yet) | npm 0.7.6 2026-05-06 | Nubis-style raymarched cloud layers, shadows, weather texture | wrap | https://www.npmjs.com/package/@takram/three-clouds |
| Schneider, Vos, The Real-time Volumetric Cloudscapes of Horizon Zero Dawn, SIGGRAPH 2015 Advances (+ Nubis 2017, Nubis Evolved 2022) (`schneider-2015`) | paper | n/a | - | 2015-2023 talks | cloud density from Perlin-Worley noise + weather map, height gradients, powder term | port | https://www.guerrilla-games.com/read/the-real-time-volumetric-cloudscapes-of-horizon-zero-dawn |
| three.js webgl_volume_cloud / webgpu_volume_cloud examples (`three-volume-cloud`) | tool | MIT | JS (three.js) | r187, 2026-12 | single raymarched cloud volume in a box (3D texture): bakeable cloud asset | reference | https://github.com/mrdoob/three.js/blob/dev/examples/webgpu_volume_cloud.html |
| FarazzShaikh/three-volumetric-clouds (`farazz-clouds`) | library | none (no LICENSE file) | JS (three.js) | archived 2024-09-05 | Nubis Evolved port; read only, cannot bundle | avoid | https://github.com/FarazzShaikh/three-volumetric-clouds |
| Walt Disney Animation Studios cloud data set (`disney-clouds`) | dataset | CC BY-SA 3.0 (per ASWF list; primary README unverified) | OpenVDB | 2017 | high-detail cumulus VDB for reference/baking; ShareAlike affects derived files | reference | https://disneyanimation.com/resources/clouds |
| three.js webgpu_compute_particles_rain / _snow examples (`three-compute-weather`) | tool | MIT | JS (three.js TSL) | r187, 2026-12 | GPU rain and snow particles with collisions | reference | https://github.com/mrdoob/three.js/blob/dev/examples/webgpu_compute_particles_rain.html |
| Reed, Wyvill, Visual Simulation of Lightning, SIGGRAPH 1994 (`reed-wyvill-1994`) | paper | n/a | - | 1994 | cheap random-walk branching bolt + glow; good for stylized mesh/line bolts | port | https://doi.org/10.1145/192161.192256 |
| Azgaar Fantasy Map Generator (`azgaar-fmg`) | tool | MIT | JS (SVG, 2D) | v1.162.0, commit 2026-12-12 | 2D world maps: biomes, rivers, cultures, states; biome assignment logic | reference | https://github.com/Azgaar/Fantasy-Map-Generator |

## Licence flags

- GPL (do not bundle): Blender A.N.T. Landscape (GPL-2.0-or-later), acfaruk/proc-rock (GPL-3.0).
- No licence file (all rights reserved; read only): FarazzShaikh/three-volumetric-clouds (also archived), Ameobea/three-volumetric-pass, wattzhikang/terrainHydrology, IoTone/burisu, weigert/SimpleErosion, huw-man GPU erosion. Not used in tables except as `avoid`.
- ShareAlike: Disney cloud data set (CC BY-SA 3.0, per ASWF list): baked outputs derived from it would be ShareAlike. Use for reference only.
- Non-commercial: jasonwebb 2d-space-colonization / differential-growth experiments are CC BY-NC-SA 4.0: do not port code; use the Runions 2007 paper instead.
- Attribution: Copernicus DEM needs the source notice and disclaimer when distributing derived terrain.
- Unverified on primary page: JangaFX VDB licence (CC0 per ASWF list), Disney clouds README, Inigo Quilez site (blocked from sandbox), Dean 1991 paper citation.
