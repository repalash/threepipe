# Rocks and minerals (props set 4, `rocks`): spec

Ten natural assets from the asset inventory (revision 6, "Terrain and landforms › Rocks and minerals"; 18 to 30 genres
each): ore node, crystal cluster, rock pillar, rock cluster, pebbles, stone slab, meteorite, stalagmite (with
stalactite), scree, and a plain boulder. They are built like sets 1 to 3 (demos/props-set: the modelling command API on
the mesh kernel, run.mjs checks, catalog.mjs export). No game's look is copied.

These are natural forms: there are no makers' sheets. The truth is geology and mineralogy: grain-size classes, shape
classes, crystal angles from the unit cell, growth laws, survey sizes, ore deposit models. Every number has a source, or
is marked **(chosen)**. "Read" means I opened the source and read the passage; "summary" means I saw it only in a search
summary or abstract (weaker; listed in section 9). Nothing here is geometry yet: phase 2 starts after your OK.

## 0. Rules for the whole set

- Units: metres in the model, millimetres or centimetres in this file. Y up. Origin on the ground at the centre of the
  footprint (bounds centre in x and z). Front +z has no meaning for a rock: a seed turns the rock about y instead.
- **Ground**: a rock is buried by a stated depth `embed` and cut flat there (a `bisect` with fill at y = -embed),
  so the part above y = 0 is the visible rock, the part below hides the seam on uneven terrain, and the bottom is one flat
  face (cheap, and a clean collider). `meta.ground = false`; the checks measure min y = -embed instead (open question 2).
  Exceptions: pebbles (too small; they sink by 25% of c, no cut) and the stalactite (hangs from its origin, section 1.8).
- **Seeds**: `b.params.seed` drives every random draw through one seeded generator per asset (mulberry32 **(chosen)**,
  as a small function in rock-kit). Draws happen before any LOD branch and the same number of times at every level
  (lod.md). The seed changes the shape, never the size class or the variant.
- **Variants**: named params (`variant: 'amethyst'`), listed in `meta.variants` with their catalog seeds (section 6).
  A variant changes slots and construction, never the origin rule.
- **Slots**: the shared SLOTS palette has no rock or mineral slot yet; section 0.1 lists the new ones. The props sets'
  colour override (`meta.colors`) sets a rock's colour per variant (a sandstone hoodoo is the `rock` slot in a sandstone
  colour). Wear, lichen, moss, wetness and grain are texture work: none of the four sets has textures yet
  (issues/open/props-set-catalog.md). Here that hurts more than in sets 1 to 3, because a rock's grain is most of its look.
- Facets (scripts/sample-assets/facets.mjs, only its values): `category:rock` (all), `material:stone` (all hosts),
  `material:glass` (crystals), `material:metal` (ore minerals, meteorite), `setting:` per variant (`underground` for
  cave pieces, `coastal` for the sea stack and beach pebbles, `desert` for the hoodoo, `alpine` for scree and outcrop,
  `polar` for the ice crystals and snowy scree, `lunar` for the meteorite), `palette:` per variant, and `size:` from the
  bounds (`sizeFacet`). No `era:` (natural objects have none) and no `style:` (none of its values fits).

### 0.1 New slots (to add to SLOTS in lib.mjs; all (chosen) colours, picked from the minerals' colour descriptions)

| Slot | Colour | Roughness | Metalness | Emissive / opacity | Used by | Colour basis |
| --- | --- | ---: | ---: | --- | --- | --- |
| `rock` | #8e8a83 | 0.92 | 0 | | every host rock; colour per variant | granite grey (chosen) |
| `rock-fines` | #77726b | 0.97 | 0 | | scree bed, flowstone-free cave floor patch | |
| `quartz-vein` | #d9dbdc | 0.4 | 0 | | gold, silver and gem veins | "grayish or bluish" productive quartz (USGS 36a) |
| `crystal` | #eef2f5 | 0.06 | 0 | opacity 0.55 | quartz crystals | colourless (HoM quartz) |
| `amethyst` | #7a4c9e | 0.06 | 0 | opacity 0.7 | amethyst crystals | bluish violet (HoM quartz) |
| `crystal-glow` | #74d8ff | 0.2 | 0 | emissive #3fc8ff ×2.5 | the glowing variants (game concept) | |
| `ice` | #d4eaf4 | 0.08 | 0 | opacity 0.6 | ice crystals | |
| `gold` | #d4af37 | 0.3 | 1 | | gold specks | native gold |
| `pyrite` | #c8b25a | 0.35 | 0.9 | | pyrite cubes (gold node) | |
| `chalcopyrite` | #b8973a | 0.4 | 0.8 | | copper node veinlets at depth, grains | |
| `malachite` | #2f8a5a | 0.6 | 0 | | copper node: weathered veinlets | "green and blue Cu carbonates in weathered outcrops" (USGS 17) |
| `galena` | #7d8087 | 0.35 | 0.8 | | silver node | |
| `hematite` | #3d3536 | 0.5 | 0.5 | | iron node bands | |
| `jasper` | #8b2e2a | 0.6 | 0 | | iron node chert bands | "chert beds interlayered with Fe-rich beds" (USGS 34a) |
| `coal` | #1b1b1d | 0.45 | 0 | | coal node | |
| `emerald` | #1f8a5a | 0.06 | 0 | opacity 0.7 | gem node crystals | |
| `gossan` | #8a4b22 | 0.95 | 0 | | limonite cap (copper, gold, silver nodes) | "hematitic limonite" (USGS 17) |
| `fusion-crust` | #1f1b18 | 0.55 | 0.1 | | meteorite surface | |
| `lava-glow` | #ff7a2a | 0.5 | 0 | emissive #ff4a00 ×3 | glowing meteorite core (game concept) | |
| `calcite` | #e7dcc6 | 0.6 | 0 | | speleothems, flowstone | |
| `snow` | #f4f6f8 | 0.8 | 0 | | snowy scree | |

Twenty-one slots. `rock` takes most of the set; colours per variant go in `meta.colors` (sandstone #b98a62, limestone
#c9c2b3, basalt #4a4846, black shale #2e2c2b, granite as above: all (chosen)).

## 1. The assets

### 1.1 boulder: a single boulder (variants `round`, `angular`, `flat`)

| | Value | Source |
| --- | --- | --- |
| Size class | boulder: over 256 mm; cobble 64 to 256; pebble 4 to 64; granule 2 to 4 | Wentworth 1922, Table I (read) |
| Large boulder | over 630 mm (ISO 14688-1:2017) | Wikipedia "Grain size" (secondary, read) |
| Axes | a longest, b intermediate, c shortest; b is the size that sieving and the classes use | Bunte & Abt 2001, RMRS-GTR-74, sections 2.1 and 2.2 (read) |
| Shape classes | Zingg: b/a and c/b split at 2/3 into disc, sphere (equant), blade, rod | Bunte & Abt 2001, Fig. 2.22, after Krumbein 1941 (read) |
| Default | b = 0.8 m, a = 1.2 m, c = 0.62 m above ground + embed 0.12 m (c/b 0.92, b/a 0.67: equant) | **(chosen)** inside the boulder class |
| Embed | 15% of the total height **(chosen)** | |

Variants (Zingg class and roundness):
- `round`: equant, river-worn: few scrapes (2), low-frequency noise only **(chosen)**.
- `angular`: fresh rockfall block: many scrapes (7 to 9, gl-rock's default is 7) and two global joint planes (bisect)
  **(chosen)**.
- `flat`: disc class, c/b = 0.45 **(chosen)**, lying with c vertical.

Params: `b` (0.3 to 3 m; the class stays boulder above 0.256), ratios `b/a`, `c/b` (each clamped to its class),
`variant`, `seed`. Slots: `rock`. Construction: section 2 (one rock-kit body, the ground cut).

Why ship a boulder when the webgi props library has `boulder` (8 world styles, 1728 tris): it is the base of three
other assets here (cluster, scree, ore host), it must pass its checks alone first (build order: simple first), and the
webgi one is styled by world, not by size class. Open question 1.

### 1.2 rock-cluster: boulders at rest on each other (variants `small`, `medium`, `outcrop`)

| | Value | Source |
| --- | --- | --- |
| Sizes | `small`: 3 to 5 cobbles and small boulders, b 0.15 to 0.5 m; `medium`: 4 to 6 boulders, b 0.4 to 1.4 m | classes from Wentworth 1922 (read); counts **(chosen)** |
| `outcrop` | bedrock blocks split by joint sets: 2 vertical sets about 90° apart and one sub-horizontal, spacing 0.6 to 1.5 m **(chosen)** | |
| Rest | each rock lowered onto the ground or the rocks below it until it touches (drop), then checked statically stable | method **(chosen)**; physics settle (Rapier) is not in our tools |

Parts: `rock-<i>` (rock-kit bodies, each with its own sub-seed), the lowest ones cut at -embed like a boulder, the ones
resting on rocks not cut. `outcrop`: one rounded mass cut by the joint planes into blocks (each block a separate closed
part: the mass ∩ the joint cell, Manifold INTERSECT), blocks then opened 5 to 30 mm along the joints **(chosen)** so
the joints read as dark gaps, the top blocks dropped back onto the lower ones.
Slots: `rock`. Params: `variant`, `count`, `seed`.

### 1.3 pebbles: a pebble patch, 1 x 1 m (variants `river`, `beach`, `gravel`)

| | Value | Source |
| --- | --- | --- |
| Size class | pebble 4 to 64 mm (b-axis); granule 2 to 4 | Wentworth 1922 (read); b-axis per Bunte & Abt 2001 (read) |
| `river` | rounded; shapes mixed over the four Zingg classes; imbricated: a-axis across the flow, tilted up-stream about it | imbrication along the b-axis, a transverse to flow: Bunte & Abt 2001, section 3 (read); tilt 10 to 20° **(chosen)** |
| `beach` | flatter: more discs, well sorted | beach pebbles more disc-like than river pebbles; beach sphericity < 0.66 and oblate-prolate index < -1.5 (Dobkins & Folk 1970, summary) |
| `gravel` | angular crushed or fresh gravel, granule to medium pebble (4 to 32 mm) | class from Wentworth; angularity **(chosen)** |
| Cover | 35% of the patch area in plan **(chosen)**; b drawn log-uniform within the variant's range **(chosen)** | |
| Rest | c-axis vertical, sunk by 25% of c into the bed **(chosen)**, no cut | |

Placement: Poisson-disc sampling in the patch (Bridson 2007, not read: a standard method) with a minimum spacing larger
than the sum of the two pebbles' bounding radii, so no two pebbles touch, and no pebble crosses the patch edge, so
patches tile (b.tile, step 1 m in x and in z). Open question 7 (wrap-around instead).
Parts: `pebble-<i>` (rock-kit, ico level 2, no scrapes for `river` and `beach`). Slots: `rock` (one colour per patch;
mixed lithologies need per-instance colour, a texture job).

### 1.4 scree: a talus slope tile, 4 m wide (variants `loose`, `snowy`)

| | Value | Source |
| --- | --- | --- |
| Slope | concave: 35° in the upper part, easing to 28° at the toe | scree "often close to the angle of repose", concave with a gentler foot (Statham 1973, 1976 via Wikipedia "Scree", read; Bithell & Richards 2014, read); 35° typical of natural talus (French talus survey, summary: source server down); 28° **(chosen)** |
| Sorting | coarsening downslope: large blocks roll to the foot | Kirkby & Statham 1975 via Wikipedia (read); Bithell & Richards 2014 (read) |
| Tile | 4.0 m along the contour (x, tiles), 6.2 m down the slope in plan, 3.4 m rise **(chosen)** | |
| Blocks | b from 0.08 to 0.25 m at the top to 0.25 to 0.9 m at the toe **(chosen)**; 60 to 80 blocks | classes from Wentworth |
| `snowy` | a snow layer 0.15 m deep **(chosen)** on the bed; blocks poke through | |

Parts: `bed` (the slope's solid: the concave profile prismX along x, slot `rock-fines`), `block-<i>` (rock-kit,
angular, dropped onto the bed and sunk by 15% of c), `snow` (`snowy` only: the bed's top surface offset by 0.15 m,
minus the blocks, so they only touch). No block crosses x = ±2 m, so tiles placed every 4 m do not clash.

### 1.5 stone-slab (variants `flat`, `standing`, `menhir`)

| | Value | Source |
| --- | --- | --- |
| `flat` | a bedded slab lying flat, 1.2 x 0.8 x 0.12 m **(chosen)**; faces are bedding planes; the outline is a Voronoi cell | riven stone splits "along the material's natural layers" (CED Stone brochure, summary); Voronoi outline per the inventory method |
| `standing` | 3.0 m above ground, 1.2 x 0.6 m section **(chosen)**; buried 1/4 of its length: 1.0 m | Stonehenge Stone 56: 2.13 m of 8.71 m buried (24%) (English Heritage, read); uprights 6.0 to 7.0 m long including the buried part, about 20 t (Nash et al. 2020, read) |
| `menhir` | 5.0 m above ground, tapering to the top, 1.6 x 1.0 m at the base **(chosen)**; buried 24% (1.6 m) | menhirs often taper to the top (Wikipedia "Menhir", read); the largest, the Grand Menhir Brisé, was 20.6 m and about 280 t (Wikipedia "Locmariaquer megaliths", read) |

Construction: `flat` is a rock-kit body flattened to the slab axes, cut by two bedding planes (top and bottom,
0.5 to 2° apart **(chosen)**) and by the 5 to 8 half-planes of one Voronoi cell (the bisectors to the jittered
neighbour seeds of a grid; the cell is computed in rock-kit, the cuts are `bisect`). `standing` and `menhir` use the
column mesh (section 2) with the slab section, the taper as a profile, and the buried part cut flat at -1.0 or -1.6 m.
Slots: `rock` (sarsen colour #b4ab98 **(chosen)** for `standing`, `menhir`).

### 1.6 rock-pillar (variants `hoodoo`, `sea-stack`, `spire`)

| | Value | Source |
| --- | --- | --- |
| Hoodoo | a column of soft layers under a harder cap; harder layers stand out, softer ones recede | caprock: Wikipedia "Hoodoo (geology)" (summary); "layers that stick out or recess" by their calcium-carbonate cement (NPS Bryce Canyon, read) |
| Hoodoo size | from the height of a person to over a 10-storey building; default 6 m **(chosen)**, cap 0.6 m thick and 1.3 x the neck's width **(chosen)** | Wikipedia (summary) |
| Sea stack | a pillar left when a sea arch's roof falls; waves cut along joints and bedding; continuous wave attack undercuts it at sea level | Wikipedia "Stack (geology)" (read) |
| Sea-stack size | Old Man of Hoy 137 m, Dún Briste about 50 m; default 20 m **(chosen)** with a notch 1.5 m high at the base **(chosen)** | Wikipedia "Stack (geology)", "Old Man of Hoy" (read) |
| Sea-stack beds | soft pebbly beds alternating with harder flagstones: a notched, slab-like profile | Old Man of Hoy (Wikipedia, read) |
| Spire | a tall, tapering pinnacle without a cap; default 12 m, base 3 m **(chosen)** | |

Construction (section 2): the column mesh; the radius at each height is a strata profile (hard layers wide, soft
ones narrow) from a layer sequence drawn per seed, times a slow noise around the axis; the sea stack is then cut by 3
to 5 vertical joint planes (`bisect`) so it has flat cliff faces. Slots: `rock` (hoodoo `rock` in sandstone pink
#c98c6b, sea stack red sandstone #9e5a45, spire grey: all **(chosen)**). Params: `variant`, `height`, `seed`.

### 1.7 crystal-cluster: crystals on a rock base (variants `quartz`, `amethyst`, `ice`, `glowing`)

| | Value | Source |
| --- | --- | --- |
| Quartz habit | hexagonal prism m{10-10} terminated by the rhombohedra r{10-11} and z{01-11}; may be flattened or distorted; parallel to divergent groups | Handbook of Mineralogy, Quartz (read) |
| Quartz cell | a = 4.9135 Å, c = 5.4050 Å (c/a = 1.1000) | Handbook of Mineralogy, Quartz (read) |
| Angles (from the cell) | m∧m 60.00° (pole angle; 120° inside), c∧r 51.79°, m∧r 38.21°, r∧z 46.27°, r∧r' (over the apex) 85.76° | computed from a and c as angles between reciprocal-lattice poles (for {10-11}: tan(c∧r) = (2/√3)(c/a)); r∧z 46°16′ matches the Mineralogical Magazine value (summary) |
| Size | crystals up to 6 m and 36 t occur; default cluster base 0.6 m, crystals 4 to 25 cm long, length / width 2.5 to 5 **(chosen)** | HoM (read) for the maximum |
| Growth | crystals that are not about perpendicular to the substrate are blocked by their neighbours (geometrical selection), so a druse's crystals point outward, near the substrate normal: spread ±35° **(chosen)** | Sunagawa, Crystals (Cambridge 2005), chapter on polycrystalline aggregates (summary) |
| `amethyst` | the same habit and angles (amethyst is quartz) in a violet slot; short prisms, the terminations dominant, in a hollow (geode) of basalt | quartz colour "bluish violet" (HoM, read); geodes in basalt (UFRGS and Santa Catarina studies, summary); short prisms **(chosen, not sourced)** |
| `ice` | hexagonal prisms with flat basal ends (m{10-10} + c{0001}): angles 60° and 90° only, so no c/a needed | ice Ih is hexagonal (Röttger et al. 1994, abstract) |
| `glowing` | the quartz habit, slot `crystal-glow` (a game concept; the form stays the real quartz habit) | **(chosen)** |

Construction: the base is a rock-kit body (ico 3). Each crystal is a convex body made by `bisect` with fill (clearOuter)
of a box by its 12 face planes: 6 prism faces at the drawn width, 3 r and 3 z faces whose distances set the termination
(r larger than z, as on most quartz **(chosen)**), and a base plane below the host surface. The pole directions come from
the cell (rhombohedral faces at 51.79° from the c-axis), turned into each crystal's frame. Crystals are rooted: the host
is cut by every crystal (Manifold DIFFERENCE), so crystal and host only touch. Slots: `rock` (basalt colour for
`amethyst`), `crystal` / `amethyst` / `ice` / `crystal-glow`.

### 1.8 stalagmite (variants `stalagmite`, `stalactite`, `column`, `cluster`)

| | Value | Source |
| --- | --- | --- |
| Stalagmite shape | under constant conditions a stalagmite grows into an equilibrium shape: a cylinder of radius Req with a rounded top, which then moves straight up; shapes from 5 cm to 20 m across scale onto one curve | Dreybrodt & Romanov 2008, Acta Carsologica 37/2-3 (read) |
| Req | Req = sqrt(Vdrop / (π α τ)); example Vdrop 0.1 cm³, α 1.3e-5 cm/s (10 °C), τ 30 s gives Req = 9 cm | the paper's example (read); the closed form is mine: its equations are images I could not read, and it reproduces their 9.03 cm |
| Top profile | from mass balance along the film: the growth rate falls off like a Gauss function of the distance from the apex; I integrate x'(l) = exp(-(2/Req²) ∫0..l x ds), y'(l) = -sqrt(1 - x'²) | the Gaussian fall-off is stated (read); this ODE is my derivation of their eqs. 8 to 15 (not read): to check against their Fig. 6 in phase 2 |
| Sizes | diameters from a few cm to several m; candle stalagmites 4 to 10 cm; the largest known, Cueva Martín Infierno (Cuba), 70 m high and 20 m across | Dreybrodt & Romanov 2008 (read) |
| Rings | a change in drip interval changes Req, so radius bands along the height record drip history: Req ∝ τ^-1/2 | from the Req formula (read) |
| Stalactite shape | an ideal shape that natural stalactites (Kartchner Caverns) match: ρ = (4/3)(ζ^1/2 + 2)(ζ^1/2 - 1)^1/2, far from the tip ζ ∝ ρ^4/3; one shape, fitted by its aspect ratio | Short, Baygents & Goldstein 2006, Phys. Fluids 18 083101, eq. 10, stated identical to the stalactite law of Short et al. 2005 (read) |
| Defaults | stalagmite 1.5 m high, Req 9 cm; stalactite 0.8 m long, length / width 6; column 3.0 m floor to ceiling **(all chosen)** | |

Construction: lathe-like column meshes (section 2) of these profiles, with slow noise around the axis and the drip
rings. `stalactite`: origin at the ceiling attachment, the body hangs to -y (like a lamp's mount; meta.ground false;
open question 2). `column`: a stalactite and a stalagmite grown into each other (Manifold UNION), from y = 0 to the
ceiling height. `cluster`: 3 to 6 stalagmites of different Req on a low flowstone mound. Slots: `calcite`.

### 1.9 ore-node: a mineable outcrop with its ore (variants `iron`, `copper`, `gold`, `coal`, `silver`, `gem`)

An "ore node" is a game concept: a rock you mine. Here it is grounded in how each ore occurs, from the USGS deposit
models (Cox & Singer 1986, USGS Bulletin 1693; each model read): a host rock (rock-kit, angular, 1.4 x 0.9 x 1.1 m above
ground **(chosen)**) with the ore as real geometry: veins, bands, grains or crystals that are separate closed parts cut
into the host, which break its surface.

| Variant | How the ore occurs (USGS model, read) | Geometry here |
| --- | --- | --- |
| `gold` | 36a low-sulfide Au-quartz veins: gold in massive persistent quartz veins, "productive quartz is grayish or bluish", ribbon quartz; veins along high-angle faults and joints; quartz chips weather out | one or two steep veins (dip 60 to 85° **(chosen)**) 4 to 12 cm thick **(chosen)**, pinch-and-swell walls **(chosen)**, standing 5 to 15 mm proud of the host **(chosen: quartz outlasts the host)**; gold specks 3 to 8 mm **(chosen)** in the vein, pyrite cubes 6 to 15 mm **(chosen)** |
| `silver` | 22c polymetallic veins: quartz-carbonate veins with base-metal sulfides, comb and crustified textures; 25c Comstock: banded veins, ore minerals "only a few percent of vein" | a banded vein: quartz / galena / quartz bands **(chosen)**, galena 10 to 20% of the vein **(chosen)** |
| `copper` | 17 porphyry Cu: chalcopyrite in stockwork veinlets and disseminated grains; weathered outcrops show green and blue Cu carbonates; fractures coated with hematitic limonite | a stockwork of thin veinlets (1.5 to 3 cm, 2 to 3 directions **(chosen)**): malachite in the outer 3 cm of the host, chalcopyrite deeper **(chosen split)**; grains 8 to 20 mm **(chosen, larger than real disseminated grains so they read at 3 m)** |
| `iron` | 34a Superior Fe / 28b Algoma Fe: banded iron formation, layered at centimetre scale, chert beds between hematite and magnetite beds | the host is banded: alternating `hematite` and `jasper` bands 2 to 6 cm **(chosen, coarser than the cm scale so they read in game)**, dipping 10 to 30° **(chosen)** |
| `coal` | not a Bulletin 1693 model: a coal bed in shale or sandstone; coal breaks along cleat, two perpendicular fracture sets, face cleat spacing 0.25 to 2.5 cm in one Wyoming basin (USGS cleat studies, summary) | a coal bed 25 to 40 cm thick **(chosen)** through a black shale host; the exposed coal face stepped along cleat planes 8 to 15 cm apart **(chosen, coarser than real so it reads)** |
| `gem` | 31c emerald veins: emerald in plagioclase-dolomite veins in black shale; crustified, vuggy, coarsely crystalline | a white vein with an open pocket (vug) lined with emerald crystals: hexagonal prism + basal face (beryl's simple habit **(chosen, not sourced here)**), 1 to 4 cm **(chosen)** |

`gossan` (a param on `copper`, `gold`, `silver`): the top of the host is an oxidised cap in the `gossan` slot (USGS 22c
"minor gossans"; 17 "hematitic limonite"), its base a wavy surface at 60 to 75% of the height **(chosen)**.
Slots: `rock` plus the variant's ore slots (section 0.1).

### 1.10 meteorite (variants `small`, `embedded`, `glowing`)

| | Value | Source |
| --- | --- | --- |
| Fusion crust | the glassy skin from atmospheric entry, typically under 1 mm, seldom over 1 to 2 mm; rarely kept on irons unless freshly fallen | Washington University in St. Louis meteorite site (summary of its pages) |
| Regmaglypts | thumbprint-sized dimples from ablation, probably by vortices of hot gas | Wikipedia "Regmaglypt", citing WUSTL (read) |
| Density | stony meteorites 3 to 4 g/cm³ (porosity about 10%) | Britt & Consolmagno 2003, abstract (read) |
| Iron | Fe-Ni alloys, Ni 5 to 25%; 7.9 g/cm³ **(chosen: from iron 7.87 and nickel 8.9 in that range, not from a meteorite source)** | Wikipedia "Iron meteorite" (read) for the composition |
| Scale | Hoba: 2.7 x 2.7 x 0.9 m, over 60 t, tabular, no crater | Wikipedia "Hoba meteorite" (read) |
| Defaults | `small`: stony, 1 kg (about 11 x 8 x 6 cm); `embedded` and `glowing`: iron, 2 t (about 1.0 x 0.8 x 0.6 m), buried 40% **(all chosen)**; axes 1 : 0.75 : 0.57 **(chosen)** | |

The size follows from the mass param and the density: volume = mass / density, and a check measures it (section 4).
Construction: a rock-kit body with few scrapes (ablation rounds it) and regmaglypts as Voronoi cups: the radius is
lowered by depth · smoothstep of the Voronoi F1 distance (Blender's Voronoi texture, which Blender's rock generator also
displaces with), cells 2 to 4 cm on `small`, 6 to 12 cm on the 2 t bodies **(chosen: no source gives how they scale)**.
Slots: `fusion-crust`; `glowing` adds `lava-glow`: an inner body 85% of the size **(chosen)**, the crust made a shell
around it (outer minus inner), and 3 to 5 crack wedges cut through the shell so the glow shows (a game concept; the
cracks are real openings). `embedded` and `glowing` are cut flat at -embed like a boulder. No crater: that is the
inventory's `crater` asset.

## 2. Method: how the shapes are made

### 2.1 What the tools have (checked in the code, and run in Node on 2026-12-18)

- In the modelling command API (plugins/modelling/src/commands): `primitive` (cube, icosphere, ...), `lathe`, `sweep`,
  `vertices` (move vertices by index), `bisect` (Blender's Bisect: plane cut, `clearOuter`, `fill`), `boolean` (Manifold
  UNION, DIFFERENCE, INTERSECT), `modifier` with `subsurf` (OpenSubdiv port, creases) and `apply`, `subdivide`,
  `crease`, `mergeByDistance`, `bevel`, `import` (GLB, glTF, OBJ, STL, PLY as base64 `data`), `measure` (bounds,
  overlaps, topology with volume, closed, components), `inspect` with `detail` (vertices, faceVerts), `validate`.
- Not in the command API: noise or a Displace modifier, a Smooth modifier, convex hull, remesh, decimate, Voronoi
  fracture. The procedural plugin (plugins/procedural) has Blender's noise textures (Perlin fBm, ridged multifractal,
  Voronoi: src/blender/noiseTextures.ts), a convex hull node and the `geometryNodes` modifier, but the Node CLI session
  (plugins/modelling-cli/src/node/NodeSession.ts) loads only ModellingPlugin, so none of it runs in run.mjs.
- Run in the Node CLI (tmp test in the scratchpad, not committed): an OBJ `import` of a 4,298-triangle displaced
  icosphere (77 ms), `bisect` with fill, a cube `boolean` DIFFERENCE, `subsurf` add and apply; all closed, winding
  consistent, `validate` PASS.

### 2.2 The method: rock-kit (one shared core for the set)

The rock generators I read:
- **gl-rock** (Erkaman, MIT; .repos/gl-rock, `example/rock.js` `Rock()`, `example/scrape.js` `scrape()`): a sphere, then
  N "scrapes" (pick a vertex not too close to the others, flood-fill the vertices within a radius, project them onto a
  plane set `strength` below the surface along the normal: flat patches), then Perlin noise, then scale per axis.
  Defaults: scrape count 7, min distance 0.8, strength 0.2, radius 0.3, noise scale 2, strength 0.2 (rock_obj.js).
- **Blender's Rock Generator** (Paul Marshall, GPL-2.0+; .repos/blender-addons, `add_mesh_extra_objects/add_mesh_rocks/
  rockgen.py` `generateObject()`, `generateRocks()`): one of 12 random polyhedral cages with seeded edge creases, two
  Subsurf modifiers, four Displace modifiers (Musgrave for dents, Voronoi, then two random textures for roughness), an
  optional Smooth.
- **proc-rock** (acfaruk, GPL-3.0; .repos/proc-rock): pipelines named after igneous, sedimentary and metamorphic rock;
  plane cuts with noisy planes (`lib/src/mod/cut_plane_modifier.cpp`), displacement along normals, and for layering a
  ridged multifractal sampled with x and z scaled by 0.05 so it varies mostly with height
  (`app/src/abstracted_pipeline/sedimentary_pipeline.cpp`).

What rock-kit does (folder `demos/props-set/rock-kit/`, imported by the asset builders like `kit/kit.mjs`):

1. **Base mesh, in JS**: an icosphere by midpoint subdivision (level 2 to 4) for compact rocks, or a column mesh (rings
   x segments with a pole at each end) for tall ones. The icosphere replaces gl-rock's UV sphere (no pinched poles) and
   has a useful property: the vertices of level n are a subset of level n + 1, so a coarser LOD samples the same surface.
2. **A radial function**: each vertex moves along its ray from the core centre (the column axis for column meshes) to
   r(u) = scale(u) x scrapes(u) x (1 + noise(u)). The shape is star-shaped by construction, so it cannot fold through
   itself (checked: section 4).
3. **Scrapes** (ported from gl-rock's `scrape`, MIT): the same seeded spot selection with a minimum distance, the same
   flood fill, but the vertex is moved along its ray to the plane (a ray-plane intersection) instead of along the
   plane normal. That keeps step 2's guarantee. Strength and radius are in metres, scaled by the rock's size.
4. **Noise** (the method of Blender's Displace stack and proc-rock's displace-along-normals): Blender's Perlin fBm for
   the form, a ridged multifractal for strata (sampled with x and z scaled by 0.05, the proc-rock setting) on pillars
   and slabs, Voronoi F1 for regmaglypts. Ported to `rock-kit/noise.mjs` from our own port of Blender's `noise.cc`
   (plugins/procedural/src/blender/noiseTextures.ts: `perlinSigned`, `perlinFbm`, `perlinRidgedMultiFractal`,
   `voronoiF1N`, with their hash helpers from src/blender/noise.ts). Open question 3.
5. **Scale** per axis to the drawn a, b, c exactly, then shift so the footprint is centred.
6. **Hand-off**: the mesh goes to the CLI as an OBJ string in an `import` command (`b.run({op: 'import', format: 'obj',
   data, name})` then `b.add(name, slot)`), so no shared file changes for this.
7. **Global planes in the kernel**: joints, bedding, Voronoi slab edges, the ground cut and crystal faces are `bisect`
   with fill (clean straight edges; radial projection would leave zig-zag edges where two planes meet).
8. **Inclusions in the kernel**: veins, bands, grains, crystals and pockets are separate closed parts. The host is cut by
   each (Manifold DIFFERENCE), so they only touch, and they reach past the host's surface.
9. **Drop** (rock-cluster, scree, pebbles on scree): a rock is lowered in JS along -y until its lowest vertex meets the
   ground or a triangle of a rock placed before it (vertical ray casts against the JS meshes), then sunk 2 mm
   **(chosen)** so the contact has volume. A Rapier settle would be better (inventory refs; open question 6).

Licences: gl-rock is MIT, so its scrape is ported as code with credit. Blender's add-on (GPL-2.0+) and proc-rock
(GPL-3.0) are read as method references only; no code from them goes into threepipe (Apache-2.0).

Shading: rock bodies shade by angle at [30, 35, 45]° per LOD **(chosen)** (the coarse mesh's faces meet at bigger
angles), so scrape and bisect edges stay crisp while the noise stays smooth; crystals at 10° (their faces are planes).

## 3. Levels of detail and budgets

The icosphere level drops by one per LOD (x1/4 triangles: LOD 1 ≈ 0.25, LOD 2 ≈ 0.06 of LOD 0), column meshes halve
rings and segments. Same seeds, same planes, same draws at every level. Each level is rescaled per axis to LOD 0's
bounds, so the switch does not pop (run.mjs checks bounds within 1 px at the switch distance). Switch distances are
max(6, 3·diag) and max(18, 9·diag); 1 px = 0.000863 x distance.

| Asset (default) | Diag | LOD 1 at (1 px) | LOD 2 at (1 px) | LOD 0 | LOD 1 | LOD 2 | Slot drops |
| --- | ---: | --- | --- | ---: | ---: | ---: | --- |
| boulder | 1.57 m | 6.0 m (5 mm) | 18 m (16 mm) | 5k | 1.3k | 350 | none |
| rock-cluster medium | 3.5 m | 10 m (9 mm) | 31 m (27 mm) | 15k | 4k | 1k | none |
| rock-cluster outcrop | 5.5 m | 16 m (14 mm) | 49 m (42 mm) | 10k | 2.5k | 700 | none |
| pebbles (1 m patch) | 1.4 m | 6.0 m (5 mm) | 18 m (16 mm) | 26k | 6.5k | 1k | none; LOD 2 keeps the largest third and the edge pebbles (bounds) |
| scree | 8.1 m | 24 m (21 mm) | 73 m (63 mm) | 22k | 5.6k | 1.3k | none |
| stone-slab flat / standing / menhir | 1.5 / 3.3 / 5.3 m | 6 / 10 / 16 m | 18 / 30 / 48 m | 4k / 6k / 8k | 1k / 1.5k / 2k | 300 / 400 / 500 | none |
| rock-pillar hoodoo / spire / sea-stack | 6.8 / 12.7 / 23 m | 20 / 38 / 69 m | 61 / 115 / 207 m | 15k / 19k / 38k | 3.8k / 4.8k / 9.6k | 1k / 1.2k / 2.4k | none |
| crystal-cluster | 1.0 m | 6.0 m (5 mm) | 18 m (16 mm) | 2.5k | 1k | 300 | none; crystals under 3 px wide at a level's distance drop (same slot) |
| ore-node | 2.0 m | 6.0 m (5 mm) | 18 m (16 mm) | 8k | 2.5k | 800 | `gold` and `pyrite` at LOD 2 (specks of 3 to 15 mm are under 1 px at 18 m; the vein, the identity, stays) |
| meteorite small / 2 t | 0.15 / 1.6 m | 6.0 m | 18 m | 1.3k / 5k | 320 / 1.3k | (2 levels) / 350 | `small`: 2 levels (under 1.3k) |
| stalagmite / stalactite / column / cluster | 1.6 / 0.8 / 3.1 / 1.8 m | 6 to 9 m | 18 to 28 m | 5k / 2.3k / 8k / 12k | 1.3k / 600 / 2k / 3k | 320 / (2 levels) / 500 / 750 | stalactite: 2 levels |

All budgets are (chosen) starting points, measured and corrected after the build as in sets 1 to 3. Under 1k triangles
an asset ships 1 or 2 levels. Pebbles are the heaviest per square metre: a game would use them as a close-up patch only.

## 4. Checks and pass marks

The run.mjs checks as before (envelope, landmarks, contacts, overlaps, validate, closed and outward, budget, LOD bounds,
slots and ratios, tiling), plus these. Each new check is first seen to fail on a planted fault (review.md).

| Check | How | Pass |
| --- | --- | --- |
| Manifold, outward | existing: `measure topology` closed, volume > 0; `validate` | every part |
| No self-intersection | radial bodies: every face's tetrahedron with the core centre (or axis point) has positive volume, from `inspect` detail; it proves the radial projection is one-to-one. Boolean results are Manifold output (manifold by construction) | min tetra volume > 0 |
| Embedded by a stated depth | landmark min y = -embed; the section at y = 0 has area ≥ 25% of the plan box **(chosen)** (no rock balanced on a point) | ±0.5 mm; ≥ 25% |
| Size class | b-axis (and a, c) from the vertices along the rock's own axes; the variant's class (Wentworth) and Zingg ratios | inside the class; ratios ±0.02 of the drawn ones |
| Crystal face angles | from each crystal's face normals (`inspect` faces): m∧m, m∧r, r∧z, c∧r (quartz, amethyst, glowing); m∧m, m∧c (ice, emerald) | 60.00°, 38.21°, 46.27°, 51.79°; 60.00°, 90.00° all ±0.05° |
| Crystals rooted, apart | each crystal ∩ the uncut host has volume > 0; its exposed length ≥ 60% **(chosen)**; crystals pairwise only touch (`touches`) | all |
| Inclusions break the surface | for every vein, band, grain, crystal and pocket: its intersection with the host's surface band (host minus the host shrunk by 10 mm) has volume > 0; veins and bands on both sides (2 components) | all |
| Vein proud | the vein's outer faces lie 5 to 15 mm outside the host surface along the surface normal **(chosen)** | `gold`, `silver` |
| Rest and stability | every cluster, scree and pebble-on-scree rock touches a support (ground or rock: Manifold intersection 0 < thickness ≤ 3 mm); its volume centroid lies over the convex hull of its contact points | all rocks |
| Scree slope and grading | the bed's upper face measured at 35.0° and the toe at 28.0°; mean b of the lowest third ≥ 1.5 x the top third **(chosen)** | ±0.1°; ratio |
| Tiles | existing `b.tile`: pebbles 1 m in x and in z; scree 4 m in x | no shared volume |
| Meteorite mass | measured volume x density = mass | ±2% |
| Glow shows | `glowing`: the crust shell is one surface component after the cracks (they reach the core) | 1 component |
| Speleothem profiles | `sectionWidth` at 5 heights against the Dreybrodt–Romanov profile (stalagmite: 2·Req below 2·Req from the apex) and the Short et al. eq. 10 profile (stalactite) | ±2% |
| Pillar profile | hoodoo cap wider than the neck under it (≥ 1.2 x); sea stack notch: section at 0.75 m narrower than at 3 m | as stated |
| Seeds | same params and seed give the same command list (hash); seeds 1, 42, 9999 stay in the class and the envelope tolerance | all |

What these cannot see: how natural the rock looks (a reviewer and GPU sheets, review.md), lichen, grain and colour
variation (textures), and whether a pile would survive a physics step (no simulation).

Envelope tolerance for natural shapes: the generated body is scaled to its drawn axes, so envelopes are checked to
±1 mm like the other sets; landmarks of drawn values (embed, crystal lengths, slab thickness) ±0.5 mm.

Look (as the other sets): GPU sheets on the host, never software rendering: the 6 orthographic views, a 3/4 view, a
game view (1.7 m eye height at 5 and 15 m), close-ups of every inclusion and crystal root, each LOD at its switch
distance, three seeds side by side, and a set sheet with a 1.8 m figure.

## 5. Needs from the shared tools

Kept small and backward-compatible, because three sets build in parallel in this worktree.

1. **lib.mjs, SLOTS**: add the 21 slots of section 0.1 (new keys only). Needed: `b.add` throws on an unknown slot.
2. **run.mjs, variants**: `--variant <key>` reads `mod.meta.variants[key]` (`{params}`), builds with
   `new Builder(lod, params)` and writes to `tmp/props-set/<id>/<key>/`. Without the flag: `{}` and the old folder, as
   now. Needed: today run.mjs always builds with empty params, so no variant or seed can be checked.
3. **run.mjs, a measured-check hook**: `b.verify(label, cmds, fn)`: run.mjs appends `cmds` (inspect, booleans, measures)
   after the existing ones and calls `fn(results)` → `{got, want, ok}` for a report row. Needed: the natural-form checks
   (tetra volumes, face angles, axes, surface band, stability) read vertices and faces; none of the current checks does.
   One generic hook instead of ten special checks.
4. **catalog.mjs**: a `rocks` set (a ROCKS table, a SETS entry, `--set rocks`), and one catalog item per entry of
   `meta.variants` with its params and seed in `metadata.recipe`. Needed: a set entry is required to export at all.

Not needed: the OBJ hand-off (`b.run` + `b.add` exist), the noise (a copy in rock-kit), the ground rule (`meta.ground =
false` plus a landmark), bisect and booleans (exist).

Gaps found, for issues/open (not to fix in this set): no noise, Displace or Smooth in the command API; no convex hull
command; the procedural plugin's `geometryNodes` cannot run in the Node CLI; no Rapier settle for piles; OBJ import
brings no UVs (rocks will need triplanar or generated UVs when textures come).

## 6. Variants and catalog seeds

| Asset | Variants | Seeds in the catalog | Items |
| --- | --- | --- | ---: |
| boulder | round, angular, flat | 2 each | 6 |
| rock-cluster | small, medium, outcrop | 2 each | 6 |
| pebbles | river, beach, gravel | 1 each (a patch is many rocks already) | 3 |
| scree | loose, snowy | 1 each | 2 |
| stone-slab | flat, standing, menhir | 2 each | 6 |
| rock-pillar | hoodoo, sea-stack, spire | 1 each, 2 for hoodoo | 4 |
| crystal-cluster | quartz, amethyst, ice, glowing | 2 each | 8 |
| ore-node | iron, copper, gold, coal, silver, gem (gossan on copper) | 1 each | 6 |
| meteorite | small, embedded, glowing | 2 each | 6 |
| stalagmite | stalagmite, stalactite, column, cluster | 2 each | 8 |
| | | | **55** |

Names: `<asset>_<variant>` in snake_case, `_s2` for the second seed (`crystal_cluster_amethyst_s2`). None clashes with the
webgi library's `boulder` (ours are `boulder_round` and so on).

## 7. Build order and ownership (phase 2)

Folders owned by this set: `rock-kit`, `boulder`, `rock-cluster`, `pebbles`, `scree`, `stone-slab`, `rock-pillar`,
`crystal-cluster`, `ore-node`, `meteorite`, `stalagmite` (none exists in demos/props-set today), and this spec.
Order: rock-kit with its own checks (star-shape, determinism, LOD subset), boulder, stone-slab, meteorite, pebbles,
rock-cluster, scree, stalagmite, rock-pillar, crystal-cluster, ore-node (it uses the crystal code for `gem`).

## 8. Open questions for you

1. **Boulder**: (a) ship `boulder` here (round, angular, flat), as the tested base of cluster, scree and ore host;
   (b) skip it and point to the webgi `boulder`. **Recommend (a).**
2. **Ground and hanging pieces**: (a) bury by `embed` and cut flat there (min y = -embed; the generator page must not
   lift a model to its min y), the stalactite's origin at its ceiling mount; (b) cut flat at y = 0, nothing buried, the
   stalactite's origin at its tip; (c) bury without a cut. **Recommend (a).**
3. **Noise code**: (a) copy the four Blender noise functions into rock-kit/noise.mjs from our TS port, with a header
   naming the source; (b) build plugin-procedural's dist and import it in Node (a build step for the other sets too);
   (c) load ProceduralPlugin in the CLI and use geometry-node graphs (bigger, a core change). **Recommend (a) now, (c)
   later as an issue.**
4. **Catalog size**: (a) 55 items as in section 6; (b) one seed per variant, 31 items; (c) three seeds each, about 90.
   **Recommend (a).**
5. **Game concepts** (glowing crystals, glowing meteorite): (a) real geometry with an emissive slot (crystal faces, a
   core behind real cracks); (b) leave them out of this set. **Recommend (a).**
6. **Piles without physics**: (a) drop until contact plus the static stability check; (b) wait for a Rapier settle step
   in the shared tools. **Recommend (a)**, and file (b) as an issue.
7. **Pebble patch edges**: (a) no pebble crosses the patch edge (tiles with a thin gap at the seam); (b) wrap-around:
   edge pebbles shared across tiles with `b.tile.shared` (seamless, but a game must drop the duplicates); (c) not
   tileable. **Recommend (a).**
8. **Pillar heights**: (a) game-sized defaults (hoodoo 6 m, spire 12 m, sea stack 20 m) with a height param up to the
   real range; (b) real-scale defaults (sea stack 50 m). **Recommend (a).**

## 9. Sources and what I could not verify

Read (the passage itself):
- Wentworth C. K. 1922, A scale of grade and class terms for clastic sediments, J. Geology 30: Table I
  (https://zenodo.org/record/1431467/files/article.pdf).
- Bunte K., Abt S. R. 2001, USDA RMRS-GTR-74: axes, Zingg via Krumbein 1941, imbrication
  (https://www.fs.usda.gov/rm/pubs/rmrs_gtr074.pdf).
- Handbook of Mineralogy, Quartz (Mineral Data Publishing 2001): habit, cell, maximum size
  (https://www.handbookofmineralogy.org/pdfs/quartz.pdf).
- Short M. B., Baygents J. C., Goldstein R. E. 2006, A free-boundary theory for the shape of the ideal dripping icicle,
  Phys. Fluids 18 083101, eq. 9 and 10 (https://www.damtp.cam.ac.uk/user/gold/pdfs/icicles.pdf).
- Dreybrodt W., Romanov D. 2008, Regular stalagmites: the theory behind their shape, Acta Carsologica 37/2-3, 175-184
  (https://ojs.zrc-sazu.si/carsologica/article/download/145/135/282).
- Bithell M., Richards K. S. 2014, Simulation of scree slope dynamics, Earth Surf. Process. Landforms (Cambridge
  repository).
- Cox D. P., Singer D. A. (eds.) 1986, Mineral Deposit Models, USGS Bulletin 1693: models 17, 22c, 25c, 28b, 31c, 34a,
  36a (https://pubs.usgs.gov/bul/b1693/html/).
- Nash D. J. et al. 2020, Origins of the sarsen megaliths at Stonehenge, Science Advances 6(31) eabc0133.
- English Heritage, "30 things you might not know about Stonehenge" (Stone 56).
- Britt D. T., Consolmagno G. J. 2003, Stony meteorite porosities and densities, MAPS 38(8): abstract (via OpenAlex).
- NPS Bryce Canyon, Hoodoos page; Wikipedia: Scree, Stack (geology), Old Man of Hoy, Regmaglypt, Iron meteorite, Hoba
  meteorite, Menhir, Locmariaquer megaliths, Grain size.
- Code: gl-rock (MIT), Blender add_mesh_rocks (GPL-2.0+), proc-rock (GPL-3.0), cloned in .repos/; our
  plugins/procedural/src/blender/noiseTextures.ts.

Summary only (seen in a search result or abstract, not read in full; weaker):
- 35° typical natural talus, break at 33-34° (a French talus study; its server was down).
- Dobkins & Folk 1970 beach-pebble thresholds; Sunagawa 2005 geometrical selection; Röttger et al. 1994 ice Ih;
  the Mineralogical Magazine r∧z 46°16′ (it matches my computed 46.27°); WUSTL fusion-crust thickness; USGS coal cleat
  spacing; Wikipedia "Hoodoo" size range; CED Stone on riven slabs; amethyst geodes in basalt (UFRGS, Santa Catarina).

Could not verify, so marked (chosen) or flagged above:
- Stalactite and Short et al. 2005 PRL itself (I used the 2006 paper, which states the same law).
- The Dreybrodt–Romanov equations (images): my ODE reproduces their Req example; check it against their Fig. 6.
- Amethyst's short-prism habit, beryl's habit, regmaglypt size scaling, vein thicknesses (USGS gives none), the
  Blair & McPherson boulder subclasses, an iron-meteorite density from a meteorite source, flagstone thickness standards
  (EN 1341 not read).
- Mindat (403) and the APS papers (paywalled) could not be opened.

## 10. As built (2026-12-18; all 55 catalog variants pass run.mjs, `**ALL PASS**` at every level)

Approved answers used: our own boulder; buried rocks cut flat at the buried depth, the stalactite mounted at its
ceiling; noise copied locally (rock-kit/noise.mjs, checked equal to the TS port: perlin, fBm and ridged to 0, Voronoi
F1 to 8e-8 over 2000 points); 55 items; glowing variants as real geometry; piles by dropping; pebbles not crossing the
patch edge; pillars at game size. Builders: `rock-kit/` (core, noise) and the ten asset folders; each module lists its
catalog items in `meta.variants` (`node demos/props-set/run.mjs <id> --variant <key>`).

Triangles per level, measured (LOD 0 / 1 / 2), every variant:

| Asset | Variants (catalog keys) | Triangles | Notes |
| --- | --- | --- | --- |
| boulder | round, round-s2, angular, angular-s2, flat, flat-s2 | 4582/1208/332, 4540/1192/330, 4744/1226/336, 4580/1218/338, 4106/1108/318, 3748/1028/302 | measured axes = drawn axes to 0.5 mm; ground section 50 to 60% |
| stone-slab | flat, flat-s2, standing, standing-s2, menhir, menhir-s2 | 2608/796/292, 2740/920/358, 4802/1264/342, 4792/1262/340, 7622/1988/504, 7550/1970/500 | |
| meteorite | small, small-s2, embedded, embedded-s2, glowing, glowing-s2 | 1280/320/80 (x2), 5120/1280/320 (x2), 8416/2526/780, 8446/2548/792 | mass check: 1.000 kg (0.294 L) and 2000 kg within 2% |
| pebbles | river, beach, gravel | 18800/4700/1240, 21840/5460/1320, 13520/5880/1720 | 235, 273, 676 pebbles; cover 35% drawn |
| rock-cluster | small, small-s2, medium, medium-s2, outcrop, outcrop-s2 | 3762/992/280, 4950/1332/382, 11962/3150/860, 13086/3458/956, 6742/2498/1080, 7056/2484/1012 | |
| scree | loose, snowy | 18040/4564/816, 25126/8334/2740 | slope measured 35.00° / 28.00°; grading 1.78 (121 blocks) |
| stalagmite | stalagmite(-s2), stalactite(-s2), column(-s2), cluster(-s2) | 5120/1280/320, 2304/576/144, 7344/1888/492, 5830/1608/696 (s2 alike) | profiles within 0.2% of the laws at LOD 0 |
| rock-pillar | hoodoo, hoodoo-s2, sea-stack, spire | 15486/3902/990 (x2), 38590/9694/2446, 19326/4862/1246 | hoodoo cap / neck 1.29; stack notch 0.84 |
| crystal-cluster | quartz(-s2), amethyst(-s2), ice(-s2), glowing(-s2) | 3466/1288/458, 3476/1300/380, 4190/1608/298, 4192/1620/300, 2498/728/318, 2528/740/260 (glowing = quartz) | face angles: worst error 0.13° against a pass mark of 0.05° plus inspect's rounding (up to 0.33° on a 3 mm face) |
| ore-node | iron, copper, gold, coal, silver, gem | 22434/10456/3470, 23146/11184/2542, 8190/3016/908, 16266/2022/748, 10066/3606/1472, 7542/2764/972 | every ore part reaches the surface |

Checks that were seen to fail on a planted fault (a temporary module, deleted): star-shaped (two vertices swapped:
-224 mm), ground section (a rock on a point: 1.1%), size class (a wrong b: 810 vs 800 mm). The meteorite's crack check
caught a real fault (inside-out cutters were added, not cut, by the DIFFERENCE); the cluster's Manifold check caught a
3 mm-deep slide and a 700 mm³ clash; the ore node's caught a 5.8 cm³ sliver (below).

Deviations from the spec (all chosen during the build, with the reason in the code):
- rock-kit: a scrape is a smooth-min crease (Quilez polynomial, 0.12 of the radius; joints 0.06) with no radius limit,
  and moves points only inwards; gl-rock's hard edge at `radius` and a narrower blend both showed as a saw-tooth on
  the GPU sheets. Noise is sampled on the base shape, not the unit sphere (it pinched at a slab's centre). A boulder's
  joints are made in the radial body, not by a kernel bisect (whose edge across a noisy surface was a saw-tooth).
- The star check on a column body looks from the axis at the face's height moved 1 cm into the body (a hoodoo cap's
  underside failed the first rule); boolean results (sockets, veins) get no star check: Manifold output is manifold.
- boulder: buried 15% of its height (0.111 m, the spec's table said 0.12); no seeded turn about y (the class check
  measures axes along x, y, z); angular budget 5.3k / 1.45k / 420 (its joints and cuts).
- stone-slab: the flat slab is a superellipsoid (exponent 4) whose noisy top is the riven face, the bedding cut only at
  its base; the Voronoi walls tilt up to 12°; standing stones and menhirs have a broken top (a plane 4 to 9% down,
  tilted 15 to 35°) after the first sheet showed smooth thumbs; menhir LOD 2 has 19 rings (budget).
- meteorite: no flat ground cut, so its volume is its mass; three cracks in 120° sectors (crossing ones cut the crust in
  pieces), jagged (8 steps, 4 at LOD 2), 10 to 14 cm wide; the core is 0.9 of the body and one icosphere level coarser.
- pebbles: icosphere level 1 at LOD 0 (80 triangles; level 2 would have been 60k to 220k per patch); coarser levels are
  fitted into the fine pebble's box (turned icosahedra stuck out by several mm); LOD 2 keeps pebbles over 45 mm (the
  gravel's largest 12%) and the box-making ones; the axes check runs at LOD 0.
- rock-cluster: ground rocks slide in and stop 15 mm short of touching, then back off in 5 mm steps while any point of
  one is inside the other (the slide's ray casts once missed a vertex by more than the gap: cause not found, item
  below); coarser levels keep LOD 0's places, a dropped rock falls straight down again; contacts and ground-rock
  clashes at LOD 1 and 2 are checked within 1 px of their switch distance; outcrop blocks that would hang in the air
  are left out (weathered away) with the block above them.
- scree: 3.8 m rise (spec 3.4: with a 6.2 m run it left only 0.6 m at 35°); blocks under 0.25 m one icosphere level
  coarser; snowy keeps hidden blocks in its grading but does not build them.
- stalagmite: the column's upper part aspect 3.5 (thicker), the cluster's stalagmites one ring table coarser; every
  level is fitted into LOD 0's box (6- to 16-sided rings were 13% narrower); the profile checks run at LOD 0.
- rock-pillar: beds softer and lower in contrast, noise up, after the first sheet (a turned chess piece); the notch is
  30% deep at its middle.
- crystal-cluster: a druse patch 0.22 m across, axes half-way between the surface's normal and up, spread 25° (spec
  35°; spread over the whole base they read as a pincushion); z faces set halfway between the apex and r's reach (set
  25% of the width out, they did not exist); sockets at LOD 0 only (a coarser level keeps the root inside the base).
- ore-node: proud copies (veins 10 mm, chert 3 mm) are clipped to the host's box so the node's box is the host's;
  copper's malachite fills the veinlets' outer 30 mm and the deeper chalcopyrite is not modelled (it cannot be seen),
  chalcopyrite shows as surface grains; coal cleat every 12 to 20 cm (spec 8 to 15: twice the triangles), LOD 0 only;
  budgets measured (gold 9k / 3.3k / 1k up to copper 24.5k / 12k / 2.8k: the booleans add the host's faces round every
  ore body).

Not done:
- Catalog export: catalog.mjs has no `rocks` set and builds `{}` params (a shared change, asked for in the report).
- Textures: rocks are flat colours; grain, lichen, the ore's lustre and the fusion crust's sheen are texture work.
- The stalactite hangs below the review page's ground (its origin is the ceiling mount), so its sheet shows it only
  from the front.
- A planted-fault run for the face-angle, crack, grading and stability checks (they caught real faults instead).
- Why `fallDistance` missed one slide contact (rock-cluster medium seed 1, rock 3 on rock 0): a verified back-off
  covers it.
