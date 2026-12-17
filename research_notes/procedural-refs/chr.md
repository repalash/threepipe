# Characters and creatures: procedural references (tree-chr)

Research for the threepipe asset inventory, 2026-12-17. Area: `characters` (47 assets) and `creatures` (115 assets). Machine-readable copy: `chr.json`.

## Summary

1. Humans: build ONE JS body generator from CC0 MakeHuman data (MPFB2; Anny 2025 adds all ages, Apache-2.0 code), rig it to VRM 1.0 humanoid bones with a Mixamo-name alias map; avoid SMPL/SMPL-X, SMAL and non-open FLAME (non-commercial, no redistribution).
2. Variety comes from kits, not new bodies: outfit/armour/weapon/headwear parts on attach points with weighted texture variants and basic/advanced/elite ranks, exactly the 0 A.D. actor model (verified in its repo).
3. Animals: no open parametric animal model exists; write one generator per body plan (quadruped, bird, fish, serpent, arthropod, cephalopod) that emits mesh + skeleton + weights, proportions from PhyloPic silhouettes and Smithsonian CC0 scans, gaits from Muybridge (PD) + procedural IK (Hecker 2008, Johansen 2009).
4. Motion with clean licences: CMU mocap, 100STYLE (CC BY 4.0), Quaternius Universal Animation Library (CC0) and Kimodo (Apache-2.0 code, NVIDIA Open Model weights; its BONES-SEED data terms are gated and unverified); avoid HY-Motion (region-restricted) and SMPL/AMASS-based models such as MDM.
5. Cultures and eras: public-domain plates (Racinet 1888, Hottenroth 1884, NYPL Vinkhuijzen uniforms) + CC0 museum APIs (Met, Rijksmuseum, Smithsonian) feed per-culture kits; structure them like AoE II architecture sets / 0 A.D. civ templates so a set stays consistent.

Licence flags: GPL code (MPFB2, MB-Lab, CharMorph, mannequin.js) is fine to run offline as a tool but not to bundle; MB-Lab data is AGPL-3.0; 0 A.D. art is CC BY-SA 3.0 (reference only for a CC0 catalog); Synty and Mixamo forbid redistribution; FLAME 2023 Open and BodyParts3D need attribution (CC BY 4.0).

Verification: GitHub repos checked by cloning HEAD (last commit date, LICENSE file) and npm registry on 2026-12-17; paper DOIs via Crossref; web pages as noted. "unverified" marks what I could not open.

## Groups

### characters — Characters (rigged and posed figures)
Method: `rigged` (+ `generator`); One CC0 parametric body (MPFB2/Anny data ported to a JS generator) + a standard humanoid skeleton (VRM 1.0 bones, Mixamo-name aliases) + layered outfit/prop kits; every family is presets of that.
Signature/hard parts: Skinning that survives outfit layering and extreme proportions; one skeleton for realistic, stylized and chibi; clean licences for motion data.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| MPFB2 (MakeHuman plugin for Blender) (`mpfb2`) | tool | code GPL-3.0; assets CC0 1.0 | Python (Blender add-on) | active, last commit 2026-12-15 | parametric human body (age, sex, weight, muscle, proportions, ethnicity targets), proxies, CC0 clothes, rigs with weights (default, game_engine, mixamo, cmu_mb, openpose, rigify) | wrap | https://github.com/makehumancommunity/mpfb2 |
| Anny body model (NAVER LABS Europe, arXiv 2511.03589, 2025) (`anny-2025`) | library | code Apache-2.0; data CC0 (from MPFB2) | Python / PyTorch | v0.6 (2026-08-06), last commit 2026-10-26 | differentiable MakeHuman-based body for all ages, hands, face actions, 104-bone rig; SMPL/SMPL-X/SOMA topologies | port | https://github.com/naver/anny |
| VRM 1.0 (VRMC_vrm and related glTF extensions) (`vrm-1`) | spec | spec licence not stated on page (unverified); UniVRM code MIT | glTF 2.0 extension | spec repo last commit 2026-10-02 | humanoid bone map, expressions, look-at, MToon, spring bones, node constraints | port | https://github.com/vrm-c/vrm-specification |
| @pixiv/three-vrm (+ three-vrm-animation) (`three-vrm`) | library | MIT | JS (three.js) | v3.6.1 (npm 2026-12-01) | load VRM 0.x/1.0, normalized humanoid, spring bones, expressions, VRMA clips | wrap | https://github.com/pixiv/three-vrm |
| three.js SkeletonUtils.retargetClip + CCDIKSolver (`three-skeletonutils`) | library | MIT | JS (three.js) | r187 (npm 0.187.0, 2026-10-30) | clip retargeting between skeletons by bone-name map; CCD IK chains | wrap | https://github.com/mrdoob/three.js/blob/dev/examples/jsm/utils/SkeletonUtils.js |
| SOMA-X (NVIDIA) (`soma-x`) | library | Apache-2.0 | Python (NVIDIA Warp) | v0.3.6, last commit 2026-11-06 | canonical topology and 77-joint rig that maps body models (incl. Anny, SMPL-X, MHR) to one animation pipeline | reference | https://github.com/NVlabs/SOMA-X |
| Momentum Human Rig (Meta) (`mhr`) | library | Apache-2.0 | Python / C++ | v1.2.2, last commit 2026-12-03 | parametric body + skeleton with pose correctives; open alternative to SMPL | reference | https://github.com/facebookresearch/MHR |
| SMPL / SMPL-X (MPI-IS) (`smpl-x`) | dataset | non-commercial research only; no redistribution; commercial via Meshcapade | Python | smplx code last commit 2023-10-12 | the standard research body model; most motion datasets use it | avoid | https://smpl-x.is.tue.mpg.de/modellicense.html |

### civilians — Civilians
Method: `rigged` (+ `generator`); Base-body generator (age, sex, height, weight from ANSUR II percentiles) + modern clothing kit + mocap clips; presets per role.
Signature/hard parts: Children proportions (Anny covers all ages); believable variety without uncanny faces; role uniforms (hi-vis, flight suit).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Anny body model (NAVER LABS Europe, arXiv 2511.03589, 2025) (`anny-2025`) | library | code Apache-2.0; data CC0 (from MPFB2) | Python / PyTorch | v0.6 (2026-08-06), last commit 2026-10-26 | differentiable MakeHuman-based body for all ages, hands, face actions, 104-bone rig; SMPL/SMPL-X/SOMA topologies | port | https://github.com/naver/anny |
| ANSUR II anthropometric survey (US Army, 2012) (`ansur-ii`) | dataset | US government public release (no licence stated) | CSV | published data files, report NATICK/TR-15/007 | 93 body measurements of 6,068 adults (4,082 men, 1,986 women); scans not public | reference | https://www.openlab.psu.edu/ansur2/ |
| CMU Graphics Lab Motion Capture Database (`cmu-mocap`) | dataset | "free for all uses" (CMU text); cgspeed BVH conversion adds no restrictions | BVH / ASF-AMC | static archive (2003-2010s) | 2,500+ human clips: walk, run, sports, dance, everyday actions | source | https://mocap.cs.cmu.edu/ |
| 100STYLE (Mason, Starke, Komura 2022) (`100style`) | dataset | CC BY 4.0 | BVH (Zenodo) | v1, 2022-05-04 | 100 locomotion styles: walk/run/sidestep/idle/transitions, one actor | source | https://ianxmason.github.io/100style/ |
| Kimodo text-to-motion (NVIDIA) (`kimodo`) | tool | code Apache-2.0; weights NVIDIA Open Model License; training data BONES-SEED licence gated (unverified) | Python (GPU) | v1.2 (2026-10-15) | text + constraint driven human motion on SOMA 77-joint skeleton (also SMPL-X, Unitree G1) | wrap | https://github.com/nv-tlabs/kimodo |
| Holden et al., Learned Motion Matching (SIGGRAPH 2020) + Motion-Matching code (`holden-2020`) | paper | code MIT | C++ (raylib) | paper 2020 (DOI 10.1145/3386569.3392440); code last commit 2025-02-05 | motion matching runtime (Clavet GDC 2016 lineage) for responsive locomotion | port | https://github.com/orangeduck/Motion-Matching |
| HY-Motion 1.0 (Tencent Hunyuan) (`hy-motion`) | tool | Tencent community licence; excludes EU, UK, South Korea | Python (GPU) | released 2025-12-30, last commit 2026-11-13 | text-to-motion | avoid | https://github.com/Tencent-Hunyuan/HY-Motion-1.0 |
| Tevet et al., Human Motion Diffusion Model (ICLR 2023) (`mdm-2022`) | paper | code MIT; model needs SMPL + HumanML3D/AMASS (non-commercial) | Python | last commit 2025-09-30 | text-to-motion baseline | avoid | https://github.com/GuyTevet/motion-diffusion-model |

### crowd-figure — Crowd figure
Method: `rigged` (+ `shader`); LOD-only body (<1k tris) on the same skeleton; runtime instanced skinning or baked vertex-animation texture; silhouette variant as an impostor shader.
Signature/hard parts: Thousands of animated instances per draw call; desync of identical clips.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| @three.ez/instanced-mesh (InstancedMesh2) (`instanced-mesh`) | library | MIT | JS (three.js) | v0.3.16 (npm 2026-07-26) | instancing with per-instance skinning (3k animated instances demo), LOD, BVH culling | wrap | https://github.com/agargaro/instanced-mesh |
| recast-navigation-js (Recast/Detour WASM) (`recast-navigation-js`) | library | MIT | JS/WASM (three.js helpers) | v0.44.0 (npm 2026-10-30) | navmesh build + DetourCrowd agents (crowd steering, avoidance) | wrap | https://github.com/isaac-mason/recast-navigation-js |
| Quaternius packs (Universal Animation Library 1/2, Universal Base Characters, Modular Outfits, Animated Animals, Dinosaurs) (`quaternius`) | asset-pack | CC0 per pack page (some kits QAL: check each) | glTF/FBX/Blend | active (UAL2 reported 2026-02) | low-poly characters on one retargetable rig + 130+ animations; farm animals, dinosaurs | source | https://quaternius.com/packs/universalanimationlibrary.html |

### historical-people — Historical people
Method: `rigged` (+ `kit`); Same body + per-culture outfit/armour/weapon kits on attach points (0 A.D. actor model: body mesh + head/helmet/shield/weapon props + weighted texture variants); rank variants basic/advanced/elite.
Signature/hard parts: Period accuracy per culture; layered armour over cloth; mounted variants need a rider rig matched to the horse.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| 0 A.D. (Wildfire Games) (`0ad`) | asset-pack | code GPL-2.0+; art CC BY-SA 3.0 | XML/JSON + COLLADA | Release 28 "Boiorix" (2026-02); GitHub mirror at A26 | 14+ researched ancient civilisations (500-1 BC); unit templates per civ with rank variants; actor files = body mesh + props at attach points + weighted texture variants | reference | https://github.com/0ad/0ad |
| Racinet, Le Costume historique (6 vols, Firmin-Didot 1888) (`racinet-1888`) | book | public domain (author d. 1893); check rights of each scan | scans (Smithsonian Libraries, BLB Karlsruhe) | 1888 | 500 colour plates: dress, armour, arms, furniture of all periods and many cultures | reference | https://library.si.edu/digital-library/book/lecostumehistori03raci |
| Hottenroth, Trachten, Haus-, Feld- und Kriegsgeraetschaften der Voelker alter und neuer Zeit (1884-1891) (`hottenroth-1884`) | book | public domain (1884-1891); scan host unverified | scans (Europeana record, unverified link) | 1884-1891 | costume, household and war equipment of ancient to modern peoples | reference | https://www.europeana.eu/en/search?query=Hottenroth%20Trachten |
| The Met Open Access (incl. Arms and Armor, Costume Institute) (`met-open-access`) | dataset | CC0 | REST JSON API + images | live, 492,000+ public-domain images | armour, weapons, garments, jewellery of all cultures with dates and dimensions | reference | https://www.metmuseum.org/hubs/open-access |
| NYPL Vinkhuijzen collection of military uniforms (`vinkhuijzen`) | dataset | public domain in US (NYPL); other countries undetermined | images (NYPL Digital Collections) | online | 32,000+ pictures of uniforms, 17th c. to 1910, strongest on 19th c. Europe | reference | https://digitalcollections.nypl.org/collections/the-vinkhuijzen-collection-of-military-uniforms |
| Rijksmuseum data services (`rijksmuseum`) | dataset | CC0 (images and metadata) | OAI-PMH, Linked Data, IIIF | live, 600,000+ object records | Dutch Golden Age dress, prints, weapons, ship models, Asian objects | reference | https://data.rijksmuseum.nl/ |
| Age of Empires II: civilisations and shared architecture sets (`aoe2-architecture`) | book | game design reference (fan wikis; not a licence to copy) | n/a | AoE II DE; set list from fan wikis (unverified, page blocks bots) | civs grouped into shared visual sets (Western/Central/Eastern European, Mediterranean, Middle Eastern, African, Central/South/East/Southeast Asian, Mesoamerican) + 1-2 unique units each | reference | https://ageofempires.fandom.com/wiki/Architecture |

### fantasy-people — Fantasy races
Method: `rigged` (+ `generator`); Body-generator presets that push proportions (dwarf: short limbs; giant/troll: scale + mass; elf: ears/height) + race-specific heads and culture kits.
Signature/hard parts: Keeping the humanoid skeleton valid at 0.5x-3x scale and odd limb ratios; fairy wings need extra bones (VRM spring bones).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| D&D System Reference Document 5.2.1 (`dnd-srd-5-2`) | book | CC BY 4.0 | text | v5.2.1 (SRD 5.2 April 2025) | species (elf, dwarf, orc, halfling...), monster sizes and descriptions (undead, dragons, golems, mimic...) | reference | https://www.dndbeyond.com/srd |
| MPFB2 (MakeHuman plugin for Blender) (`mpfb2`) | tool | code GPL-3.0; assets CC0 1.0 | Python (Blender add-on) | active, last commit 2026-12-15 | parametric human body (age, sex, weight, muscle, proportions, ethnicity targets), proxies, CC0 clothes, rigs with weights (default, game_engine, mixamo, cmu_mb, openpose, rigify) | wrap | https://github.com/makehumancommunity/mpfb2 |
| CharMorph (`charmorph`) | tool | code GPL-3.0; per-character data licences (some AGPL) | Python (Blender add-on) | v0.4.0-3, last commit 2024-10-10 | character creator with morphs, hair, clothing fitting; MB-Lab successor | reference | https://github.com/Upliner/CharMorph |
| VRM 1.0 (VRMC_vrm and related glTF extensions) (`vrm-1`) | spec | spec licence not stated on page (unverified); UniVRM code MIT | glTF 2.0 extension | spec repo last commit 2026-10-02 | humanoid bone map, expressions, look-at, MToon, spring bones, node constraints | port | https://github.com/vrm-c/vrm-specification |
| Quaternius packs (Universal Animation Library 1/2, Universal Base Characters, Modular Outfits, Animated Animals, Dinosaurs) (`quaternius`) | asset-pack | CC0 per pack page (some kits QAL: check each) | glTF/FBX/Blend | active (UAL2 reported 2026-02) | low-poly characters on one retargetable rig + 130+ animations; farm animals, dinosaurs | source | https://quaternius.com/packs/universalanimationlibrary.html |
| KayKit Character packs (Kay Lousberg) (`kaykit`) | asset-pack | CC0 | glTF/FBX | Adventurers 1.0 (2023-09) | chunky stylized adventurers, skeletons; modular weapons/props | source | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 |
| MB-Lab (ManuelbastioniLAB fork) (`mb-lab`) | tool | code GPL-3.0; mesh/data AGPL-3.0 | Python (Blender add-on) | last commit 2024-06-08 | character-creator style humans/anime/fantasy bases | avoid | https://github.com/animate1978/MB-Lab |

### undead — Undead
Method: `rigged` (+ `generator`); Reuse humanoid rig: skeleton from anatomy meshes, zombie/mummy as body + decay/wrap modifiers, ghost as shader.
Signature/hard parts: Bone-only skinning (rigid per bone, no skin); wrap bandage generation along body.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| BodyParts3D (DBCLS) (`bodyparts3d`) | dataset | CC BY 4.0 (since 2025-02-27; older releases CC BY-SA 2.1 JP) | OBJ | Release 4.0 | full human anatomy meshes incl. every bone | source | https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html |
| Z-Anatomy (`z-anatomy`) | dataset | licence in external Z-LICENSE doc (unverified; historically CC BY-SA 4.0) | Blender / FBX | last commit 2026-12-16 | human and animal anatomy atlases | reference | https://github.com/Z-Anatomy/Models-of-human-anatomy |
| D&D System Reference Document 5.2.1 (`dnd-srd-5-2`) | book | CC BY 4.0 | text | v5.2.1 (SRD 5.2 April 2025) | species (elf, dwarf, orc, halfling...), monster sizes and descriptions (undead, dragons, golems, mimic...) | reference | https://www.dndbeyond.com/srd |
| KayKit Character packs (Kay Lousberg) (`kaykit`) | asset-pack | CC0 | glTF/FBX | Adventurers 1.0 (2023-09) | chunky stylized adventurers, skeletons; modular weapons/props | source | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 |

### skeleton — Skeleton
Method: `rigged` (+ `source`); Simplify BodyParts3D bones (CC BY 4.0) and bind each bone rigidly to the humanoid skeleton.
Signature/hard parts: Decimating the full anatomical bone set to a game-ready set; attribution needed.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| BodyParts3D (DBCLS) (`bodyparts3d`) | dataset | CC BY 4.0 (since 2025-02-27; older releases CC BY-SA 2.1 JP) | OBJ | Release 4.0 | full human anatomy meshes incl. every bone | source | https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html |
| KayKit Character packs (Kay Lousberg) (`kaykit`) | asset-pack | CC0 | glTF/FBX | Adventurers 1.0 (2023-09) | chunky stylized adventurers, skeletons; modular weapons/props | source | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 |

### ghost — Ghost
Method: `shader` (+ `rigged`); Translucent fresnel/noise shader on a body or sheet mesh; trailing hem by vertex shader.
Signature/hard parts: Sorting and depth for transparent layered volumes.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| D&D System Reference Document 5.2.1 (`dnd-srd-5-2`) | book | CC BY 4.0 | text | v5.2.1 (SRD 5.2 April 2025) | species (elf, dwarf, orc, halfling...), monster sizes and descriptions (undead, dragons, golems, mimic...) | reference | https://www.dndbeyond.com/srd |

### scifi-people — Sci-fi
Method: `rigged` (+ `kit`); Humanoid body + hard-surface armour kit; robots as rigid-part kits on joints (URDF-like), no skinning.
Signature/hard parts: Hard-surface panels that do not intersect when posed; joint limits.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| urdf-loaders (`urdf-loaders`) | library | Apache-2.0 | JS (three.js) | v0.13.1 (npm 2026-07-08) | load URDF robots: links, joints, limits; many open robot descriptions | wrap | https://github.com/gkjohnson/urdf-loaders |
| VRM 1.0 (VRMC_vrm and related glTF extensions) (`vrm-1`) | spec | spec licence not stated on page (unverified); UniVRM code MIT | glTF 2.0 extension | spec repo last commit 2026-10-02 | humanoid bone map, expressions, look-at, MToon, spring bones, node constraints | port | https://github.com/vrm-c/vrm-specification |
| MPFB2 (MakeHuman plugin for Blender) (`mpfb2`) | tool | code GPL-3.0; assets CC0 1.0 | Python (Blender add-on) | active, last commit 2026-12-15 | parametric human body (age, sex, weight, muscle, proportions, ethnicity targets), proxies, CC0 clothes, rigs with weights (default, game_engine, mixamo, cmu_mb, openpose, rigify) | wrap | https://github.com/makehumancommunity/mpfb2 |
| Kimodo text-to-motion (NVIDIA) (`kimodo`) | tool | code Apache-2.0; weights NVIDIA Open Model License; training data BONES-SEED licence gated (unverified) | Python (GPU) | v1.2 (2026-10-15) | text + constraint driven human motion on SOMA 77-joint skeleton (also SMPL-X, Unitree G1) | wrap | https://github.com/nv-tlabs/kimodo |

### robot — Robot
Method: `kit` (+ `rigged`); Rigid links + joints with limits (URDF model) from a part kit; walkers use IK.
Signature/hard parts: Mechanically plausible joints; legged gait without mocap.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| urdf-loaders (`urdf-loaders`) | library | Apache-2.0 | JS (three.js) | v0.13.1 (npm 2026-07-08) | load URDF robots: links, joints, limits; many open robot descriptions | wrap | https://github.com/gkjohnson/urdf-loaders |
| closed-chain-ik-js (`closed-chain-ik`) | library | Apache-2.0 | JS (three.js) | tag v0.0.7, last commit 2026-12-06 (npm 0.0.3, 2023-05) | general IK solver incl. closed chains, joint limits; legs, tentacles, mech rigs | wrap | https://github.com/gkjohnson/closed-chain-ik-js |
| Kimodo text-to-motion (NVIDIA) (`kimodo`) | tool | code Apache-2.0; weights NVIDIA Open Model License; training data BONES-SEED licence gated (unverified) | Python (GPU) | v1.2 (2026-10-15) | text + constraint driven human motion on SOMA 77-joint skeleton (also SMPL-X, Unitree G1) | wrap | https://github.com/nv-tlabs/kimodo |

### mascots — Stylized mascots
Method: `generator` (+ `rigged`); Simple SDF/primitive body generators (bean, chibi 2-3 heads tall, mannequin) on a reduced humanoid rig.
Signature/hard parts: Retargeting realistic clips to big-head short-limb proportions.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| mannequin.js (`mannequin-js`) | library | GPL-3.0 | JS (three.js) | v5.2.3 (npm 2024-10-06), last commit 2025-10-05 | articulated mannequin figure with posable joints, male/female/child | reference | https://github.com/boytchev/mannequin.js |
| Quaternius packs (Universal Animation Library 1/2, Universal Base Characters, Modular Outfits, Animated Animals, Dinosaurs) (`quaternius`) | asset-pack | CC0 per pack page (some kits QAL: check each) | glTF/FBX/Blend | active (UAL2 reported 2026-02) | low-poly characters on one retargetable rig + 130+ animations; farm animals, dinosaurs | source | https://quaternius.com/packs/universalanimationlibrary.html |
| KayKit Character packs (Kay Lousberg) (`kaykit`) | asset-pack | CC0 | glTF/FBX | Adventurers 1.0 (2023-09) | chunky stylized adventurers, skeletons; modular weapons/props | source | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 |
| three.js SkeletonUtils.retargetClip + CCDIKSolver (`three-skeletonutils`) | library | MIT | JS (three.js) | r187 (npm 0.187.0, 2026-10-30) | clip retargeting between skeletons by bone-name map; CCD IK chains | wrap | https://github.com/mrdoob/three.js/blob/dev/examples/jsm/utils/SkeletonUtils.js |
| Mixamo (Adobe) (`mixamo`) | tool | Adobe terms: use in projects OK, no redistribution of raw character/animation files | web service | running (terms per Adobe forum FAQ, unverified official page) | auto-rig + animation library; de facto bone naming mixamorig:* | avoid | https://www.mixamo.com/ |
| Synty POLYGON packs (`synty`) | asset-pack | paid EULA: no sharing for re-use by third parties | FBX (Unity/Unreal) | active | low-poly style reference (proportions, palette, modular outfits) | avoid | https://syntystore.com/pages/licences-overview |

### character-parts — Modular character parts
Method: `kit` (+ `generator`); Parts snap to named attach points/bones and share the body topology so they fit every body preset; layers (skin, under, outer, armour, headwear) with hide-masks.
Signature/hard parts: Fitting garments to any body (shrinkwrap + corrective morphs, or pattern-based simulation); hair cards vs strands.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| GarmentCode (Korosteleva & Sorkine-Hornung, SIGGRAPH Asia 2023) (`garmentcode`) | library | MIT | Python | v2.0.2, last commit 2025-06-29 | programmable sewing patterns (skirts, shirts, trousers, hoods), parametric fit to body; GarmentCodeData | port | https://github.com/maria-korosteleva/GarmentCode |
| MPFB2 (MakeHuman plugin for Blender) (`mpfb2`) | tool | code GPL-3.0; assets CC0 1.0 | Python (Blender add-on) | active, last commit 2026-12-15 | parametric human body (age, sex, weight, muscle, proportions, ethnicity targets), proxies, CC0 clothes, rigs with weights (default, game_engine, mixamo, cmu_mb, openpose, rigify) | wrap | https://github.com/makehumancommunity/mpfb2 |
| FLAME 2023 Open (MPI-IS) (`flame-2023-open`) | dataset | FLAME 2023 Open: CC BY 4.0 + no porn/deepfake clause; all other FLAME versions non-commercial | Python / mesh | 2023 | head shape, expression and jaw/eye pose basis | wrap | https://flame.is.tue.mpg.de/modellicense.html |
| ICT FaceKit (USC ICT) (`ict-facekit`) | dataset | MIT | Python + OBJ | last commit 2020-12-01 | realistic head with ARKit-compatible expression blendshapes, eyes, teeth | port | https://github.com/ICT-VGL/ICT-FaceKit |
| 0 A.D. (Wildfire Games) (`0ad`) | asset-pack | code GPL-2.0+; art CC BY-SA 3.0 | XML/JSON + COLLADA | Release 28 "Boiorix" (2026-02); GitHub mirror at A26 | 14+ researched ancient civilisations (500-1 BC); unit templates per civ with rank variants; actor files = body mesh + props at attach points + weighted texture variants | reference | https://github.com/0ad/0ad |
| VRM 1.0 (VRMC_vrm and related glTF extensions) (`vrm-1`) | spec | spec licence not stated on page (unverified); UniVRM code MIT | glTF 2.0 extension | spec repo last commit 2026-10-02 | humanoid bone map, expressions, look-at, MToon, spring bones, node constraints | port | https://github.com/vrm-c/vrm-specification |
| @pixiv/three-vrm (+ three-vrm-animation) (`three-vrm`) | library | MIT | JS (three.js) | v3.6.1 (npm 2026-12-01) | load VRM 0.x/1.0, normalized humanoid, spring bones, expressions, VRMA clips | wrap | https://github.com/pixiv/three-vrm |
| glTF 2.0 skins, morph targets and animation (`gltf-skins`) | spec | CC-BY-4.0 | glTF | repo last commit 2026-12-08 | joints, inverseBindMatrices, 4-weight skinning, morph targets, animation channels | port | https://github.com/KhronosGroup/glTF |

### head — Head
Method: `generator`; Head shape and expression basis (FLAME 2023 Open or ICT FaceKit) + VRM expression presets for runtime.
Signature/hard parts: FLAME 2023 Open has a no-deepfake clause; non-open FLAME versions are non-commercial.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| FLAME 2023 Open (MPI-IS) (`flame-2023-open`) | dataset | FLAME 2023 Open: CC BY 4.0 + no porn/deepfake clause; all other FLAME versions non-commercial | Python / mesh | 2023 | head shape, expression and jaw/eye pose basis | wrap | https://flame.is.tue.mpg.de/modellicense.html |
| ICT FaceKit (USC ICT) (`ict-facekit`) | dataset | MIT | Python + OBJ | last commit 2020-12-01 | realistic head with ARKit-compatible expression blendshapes, eyes, teeth | port | https://github.com/ICT-VGL/ICT-FaceKit |
| Anny body model (NAVER LABS Europe, arXiv 2511.03589, 2025) (`anny-2025`) | library | code Apache-2.0; data CC0 (from MPFB2) | Python / PyTorch | v0.6 (2026-08-06), last commit 2026-10-26 | differentiable MakeHuman-based body for all ages, hands, face actions, 104-bone rig; SMPL/SMPL-X/SOMA topologies | port | https://github.com/naver/anny |

### hair — Hair
Method: `graph` (+ `generator`); Guide curves on the scalp + interpolation/clump/curl as a geometry-nodes graph (fits our GN evaluator), baked to hair cards or ribbons for runtime.
Signature/hard parts: Card UV/alpha sorting; physics via VRM spring bones.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| MPFB2 (MakeHuman plugin for Blender) (`mpfb2`) | tool | code GPL-3.0; assets CC0 1.0 | Python (Blender add-on) | active, last commit 2026-12-15 | parametric human body (age, sex, weight, muscle, proportions, ethnicity targets), proxies, CC0 clothes, rigs with weights (default, game_engine, mixamo, cmu_mb, openpose, rigify) | wrap | https://github.com/makehumancommunity/mpfb2 |
| VRM 1.0 (VRMC_vrm and related glTF extensions) (`vrm-1`) | spec | spec licence not stated on page (unverified); UniVRM code MIT | glTF 2.0 extension | spec repo last commit 2026-10-02 | humanoid bone map, expressions, look-at, MToon, spring bones, node constraints | port | https://github.com/vrm-c/vrm-specification |
| @pixiv/three-vrm (+ three-vrm-animation) (`three-vrm`) | library | MIT | JS (three.js) | v3.6.1 (npm 2026-12-01) | load VRM 0.x/1.0, normalized humanoid, spring bones, expressions, VRMA clips | wrap | https://github.com/pixiv/three-vrm |

### outfit — Outfit
Method: `simulation` (+ `generator`); Programmable sewing patterns (GarmentCode) draped on the body offline, then baked and skinned with weights transferred from the body.
Signature/hard parts: Cloth sim in Node.js (no stable JS cloth solver: port PBD); armour is rigid kit pieces, not cloth.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| GarmentCode (Korosteleva & Sorkine-Hornung, SIGGRAPH Asia 2023) (`garmentcode`) | library | MIT | Python | v2.0.2, last commit 2025-06-29 | programmable sewing patterns (skirts, shirts, trousers, hoods), parametric fit to body; GarmentCodeData | port | https://github.com/maria-korosteleva/GarmentCode |
| MPFB2 (MakeHuman plugin for Blender) (`mpfb2`) | tool | code GPL-3.0; assets CC0 1.0 | Python (Blender add-on) | active, last commit 2026-12-15 | parametric human body (age, sex, weight, muscle, proportions, ethnicity targets), proxies, CC0 clothes, rigs with weights (default, game_engine, mixamo, cmu_mb, openpose, rigify) | wrap | https://github.com/makehumancommunity/mpfb2 |
| Racinet, Le Costume historique (6 vols, Firmin-Didot 1888) (`racinet-1888`) | book | public domain (author d. 1893); check rights of each scan | scans (Smithsonian Libraries, BLB Karlsruhe) | 1888 | 500 colour plates: dress, armour, arms, furniture of all periods and many cultures | reference | https://library.si.edu/digital-library/book/lecostumehistori03raci |
| The Met Open Access (incl. Arms and Armor, Costume Institute) (`met-open-access`) | dataset | CC0 | REST JSON API + images | live, 492,000+ public-domain images | armour, weapons, garments, jewellery of all cultures with dates and dimensions | reference | https://www.metmuseum.org/hubs/open-access |

### creatures — Creatures
Method: `rigged` (+ `generator`); One generator per body plan (quadruped, bird, fish, serpent, arthropod, cephalopod) that builds mesh + skeleton + weights together; species are presets from real measurements and silhouettes; gaits by procedural IK + keyframes.
Signature/hard parts: No open-licence parametric animal model (SMAL is non-commercial); gait variety; fur/feathers at low cost.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Muybridge, Animal Locomotion (1887) (`muybridge-1887`) | book | public domain | plates (scans on Wikimedia Commons, LoC) | 1887 | photo sequences of human and animal gaits (horse, dog, cat, birds, elephant...) for keyframe reference | reference | https://en.wikipedia.org/wiki/Animal_Locomotion |
| Hecker et al., Real-time Motion Retargeting to Highly Varied User-Created Morphologies (SIGGRAPH 2008, TOG 27(3):27) (`hecker-2008`) | paper | paper (no code) | n/a | 2008 | Spore: semantic animation + IK retarget to any limb count; creature creator | reference | https://doi.org/10.1145/1360612.1360626 |
| Johansen, Automated Semi-Procedural Animation for Character Locomotion (MSc thesis, Aarhus, 2009) (`johansen-2009`) | paper | thesis; Unity Locomotion System code (unverified licence) | C# (Unity) | 2009 (unverified) | foot placement + gait blending for any leg count on uneven ground | reference | https://runevision.com/multimedia/unity/locomotion/ |
| Wampler & Popovic, Optimal Gait and Form for Animal Locomotion (SIGGRAPH 2009) (`wampler-2009`) | paper | paper (no code) | n/a | 2009 (Crossref) | gait synthesis for arbitrary quadrupeds/bipeds by optimisation | reference | https://doi.org/10.1145/1531326.1531366 |
| UniRig (VAST-AI, "One Model to Rig Them All") (`unirig`) | tool | MIT | Python (GPU) | last commit 2026-06-04 | automatic skeleton + skinning for any mesh (humans, animals, creatures) | wrap | https://github.com/VAST-AI-Research/UniRig |
| Quaternius packs (Universal Animation Library 1/2, Universal Base Characters, Modular Outfits, Animated Animals, Dinosaurs) (`quaternius`) | asset-pack | CC0 per pack page (some kits QAL: check each) | glTF/FBX/Blend | active (UAL2 reported 2026-02) | low-poly characters on one retargetable rig + 130+ animations; farm animals, dinosaurs | source | https://quaternius.com/packs/universalanimationlibrary.html |
| SMAL animal model (MPI-IS) (`smal`) | dataset | non-commercial only; no redistribution | Python | 2017 | parametric quadruped (cats, dogs, horses, cows, hippos) | avoid | https://smal.is.tue.mpg.de/license.html |

### pets — Pets
Method: `rigged` (+ `generator`); Quadruped generator presets (dog breeds via proportion params) + small-animal and bird/fish/tortoise presets.
Signature/hard parts: Breed variety (head shape, ears, tail) from few parameters; fur shells or cards.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Muybridge, Animal Locomotion (1887) (`muybridge-1887`) | book | public domain | plates (scans on Wikimedia Commons, LoC) | 1887 | photo sequences of human and animal gaits (horse, dog, cat, birds, elephant...) for keyframe reference | reference | https://en.wikipedia.org/wiki/Animal_Locomotion |
| Quaternius packs (Universal Animation Library 1/2, Universal Base Characters, Modular Outfits, Animated Animals, Dinosaurs) (`quaternius`) | asset-pack | CC0 per pack page (some kits QAL: check each) | glTF/FBX/Blend | active (UAL2 reported 2026-02) | low-poly characters on one retargetable rig + 130+ animations; farm animals, dinosaurs | source | https://quaternius.com/packs/universalanimationlibrary.html |
| closed-chain-ik-js (`closed-chain-ik`) | library | Apache-2.0 | JS (three.js) | tag v0.0.7, last commit 2026-12-06 (npm 0.0.3, 2023-05) | general IK solver incl. closed chains, joint limits; legs, tentacles, mech rigs | wrap | https://github.com/gkjohnson/closed-chain-ik-js |

### farm-animals — Farm animals
Method: `rigged` (+ `generator`); Quadruped generator (cow, pig, sheep, goat, horse, donkey, llama, ox) + bird generator (chicken, duck, turkey); horse also needs a rider attach and harness kit.
Signature/hard parts: Horse gaits (walk/trot/canter/gallop) and rider sync.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Muybridge, Animal Locomotion (1887) (`muybridge-1887`) | book | public domain | plates (scans on Wikimedia Commons, LoC) | 1887 | photo sequences of human and animal gaits (horse, dog, cat, birds, elephant...) for keyframe reference | reference | https://en.wikipedia.org/wiki/Animal_Locomotion |
| Quaternius packs (Universal Animation Library 1/2, Universal Base Characters, Modular Outfits, Animated Animals, Dinosaurs) (`quaternius`) | asset-pack | CC0 per pack page (some kits QAL: check each) | glTF/FBX/Blend | active (UAL2 reported 2026-02) | low-poly characters on one retargetable rig + 130+ animations; farm animals, dinosaurs | source | https://quaternius.com/packs/universalanimationlibrary.html |
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Johansen, Automated Semi-Procedural Animation for Character Locomotion (MSc thesis, Aarhus, 2009) (`johansen-2009`) | paper | thesis; Unity Locomotion System code (unverified licence) | C# (Unity) | 2009 (unverified) | foot placement + gait blending for any leg count on uneven ground | reference | https://runevision.com/multimedia/unity/locomotion/ |

### woodland — Woodland
Method: `rigged` (+ `generator`); Quadruped generator presets; owl via bird generator; plantigrade vs digitigrade foot option.
Signature/hard parts: Plantigrade gait (bear, raccoon, badger) differs from digitigrade.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Muybridge, Animal Locomotion (1887) (`muybridge-1887`) | book | public domain | plates (scans on Wikimedia Commons, LoC) | 1887 | photo sequences of human and animal gaits (horse, dog, cat, birds, elephant...) for keyframe reference | reference | https://en.wikipedia.org/wiki/Animal_Locomotion |
| Wampler & Popovic, Optimal Gait and Form for Animal Locomotion (SIGGRAPH 2009) (`wampler-2009`) | paper | paper (no code) | n/a | 2009 (Crossref) | gait synthesis for arbitrary quadrupeds/bipeds by optimisation | reference | https://doi.org/10.1145/1531326.1531366 |
| Smithsonian 3D Digitization (Open Access) (`smithsonian-3d`) | dataset | CC0 for items marked CC0 | glTF/OBJ | live, ~3,500 CC0 models | scanned specimens and artefacts (fossils, animals, cultural objects) for proportion checks or direct source | source | https://3d.si.edu/cc0 |

### savanna — Savanna
Method: `rigged` (+ `generator`); Quadruped generator presets with extreme proportions (giraffe neck, elephant columns); ostrich via bird generator.
Signature/hard parts: Elephant trunk (IK/spline chain), giraffe pacing gait.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Muybridge, Animal Locomotion (1887) (`muybridge-1887`) | book | public domain | plates (scans on Wikimedia Commons, LoC) | 1887 | photo sequences of human and animal gaits (horse, dog, cat, birds, elephant...) for keyframe reference | reference | https://en.wikipedia.org/wiki/Animal_Locomotion |
| Smithsonian 3D Digitization (Open Access) (`smithsonian-3d`) | dataset | CC0 for items marked CC0 | glTF/OBJ | live, ~3,500 CC0 models | scanned specimens and artefacts (fossils, animals, cultural objects) for proportion checks or direct source | source | https://3d.si.edu/cc0 |
| closed-chain-ik-js (`closed-chain-ik`) | library | Apache-2.0 | JS (three.js) | tag v0.0.7, last commit 2026-12-06 (npm 0.0.3, 2023-05) | general IK solver incl. closed chains, joint limits; legs, tentacles, mech rigs | wrap | https://github.com/gkjohnson/closed-chain-ik-js |

### jungle — Jungle
Method: `rigged` (+ `generator`); Quadruped/primate presets; snake via serpent generator; frog, toucan, chameleon presets.
Signature/hard parts: Arboreal climbing; snake lateral undulation.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Miller, The Motion Dynamics of Snakes and Worms (SIGGRAPH 1988) (`miller-1988`) | paper | paper (no code) | n/a | 1988 (Crossref) | mass-spring travelling-wave locomotion for limbless bodies | port | https://doi.org/10.1145/378456.378508 |
| closed-chain-ik-js (`closed-chain-ik`) | library | Apache-2.0 | JS (three.js) | tag v0.0.7, last commit 2026-12-06 (npm 0.0.3, 2023-05) | general IK solver incl. closed chains, joint limits; legs, tentacles, mech rigs | wrap | https://github.com/gkjohnson/closed-chain-ik-js |
| Muybridge, Animal Locomotion (1887) (`muybridge-1887`) | book | public domain | plates (scans on Wikimedia Commons, LoC) | 1887 | photo sequences of human and animal gaits (horse, dog, cat, birds, elephant...) for keyframe reference | reference | https://en.wikipedia.org/wiki/Animal_Locomotion |

### snake — Snake
Method: `generator` (+ `rigged`); Spline body with a bone chain every N segments; travelling-wave locomotion (Miller 1988) driven at runtime.
Signature/hard parts: Ground contact on uneven terrain.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Miller, The Motion Dynamics of Snakes and Worms (SIGGRAPH 1988) (`miller-1988`) | paper | paper (no code) | n/a | 1988 (Crossref) | mass-spring travelling-wave locomotion for limbless bodies | port | https://doi.org/10.1145/378456.378508 |
| Fullik (FABRIK port, Aristidou & Lasenby 2011) (`fullik`) | library | MIT | JS (three.js) | last commit 2025-05-17 | FABRIK chain IK with constraints, multi-chain structures | port | https://github.com/lo-th/fullik |

### cold-climate — Polar
Method: `rigged` (+ `generator`); Penguin (upright bird) and seal (pinniped) presets; both need water and land locomotion.
Signature/hard parts: Two locomotion modes per animal.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Quaternius packs (Universal Animation Library 1/2, Universal Base Characters, Modular Outfits, Animated Animals, Dinosaurs) (`quaternius`) | asset-pack | CC0 per pack page (some kits QAL: check each) | glTF/FBX/Blend | active (UAL2 reported 2026-02) | low-poly characters on one retargetable rig + 130+ animations; farm animals, dinosaurs | source | https://quaternius.com/packs/universalanimationlibrary.html |

### desert-animals — Desert
Method: `rigged` (+ `generator`); Camel/meerkat via quadruped generator; scorpion via arthropod generator; vulture via bird generator.
Signature/hard parts: Camel pace gait; scorpion tail chain IK.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Muybridge, Animal Locomotion (1887) (`muybridge-1887`) | book | public domain | plates (scans on Wikimedia Commons, LoC) | 1887 | photo sequences of human and animal gaits (horse, dog, cat, birds, elephant...) for keyframe reference | reference | https://en.wikipedia.org/wiki/Animal_Locomotion |
| closed-chain-ik-js (`closed-chain-ik`) | library | Apache-2.0 | JS (three.js) | tag v0.0.7, last commit 2026-12-06 (npm 0.0.3, 2023-05) | general IK solver incl. closed chains, joint limits; legs, tentacles, mech rigs | wrap | https://github.com/gkjohnson/closed-chain-ik-js |

### wetland — Wetland
Method: `rigged` (+ `generator`); Alligator (sprawling quadruped), heron/flamingo (wader birds), otter (swimming quadruped) presets.
Signature/hard parts: Sprawling gait and swim cycles.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Wampler & Popovic, Optimal Gait and Form for Animal Locomotion (SIGGRAPH 2009) (`wampler-2009`) | paper | paper (no code) | n/a | 2009 (Crossref) | gait synthesis for arbitrary quadrupeds/bipeds by optimisation | reference | https://doi.org/10.1145/1531326.1531366 |
| Reynolds, Flocks, Herds and Schools: A Distributed Behavioral Model (SIGGRAPH 1987) (`reynolds-1987`) | paper | paper; many open ports | n/a | 1987 (Crossref) | boids: separation, alignment, cohesion for flocks, schools, herds | port | https://doi.org/10.1145/37402.37406 |

### birds — Birds
Method: `rigged` (+ `generator`); Bird generator: body, neck, beak, wing (feather cards along the arm bones), tail; flight cycles procedural; flocks via boids.
Signature/hard parts: Wing fold/unfold with feather cards; flight vs perched.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Wu & Popovic, Realistic Modeling of Bird Flight Animations (SIGGRAPH 2003) (`wu-2003`) | paper | paper (no code) | n/a | 2003 (Crossref) | wingbeat and feather model for bird flight | reference | https://doi.org/10.1145/882262.882360 |
| Reynolds, Flocks, Herds and Schools: A Distributed Behavioral Model (SIGGRAPH 1987) (`reynolds-1987`) | paper | paper; many open ports | n/a | 1987 (Crossref) | boids: separation, alignment, cohesion for flocks, schools, herds | port | https://doi.org/10.1145/37402.37406 |
| Muybridge, Animal Locomotion (1887) (`muybridge-1887`) | book | public domain | plates (scans on Wikimedia Commons, LoC) | 1887 | photo sequences of human and animal gaits (horse, dog, cat, birds, elephant...) for keyframe reference | reference | https://en.wikipedia.org/wiki/Animal_Locomotion |
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |

### marine — Marine life
Method: `generator` (+ `shader`); Fish generator (profile + cross-section curves) animated by a vertex-shader travelling wave (no skeleton); mammals rigged; jellyfish/octopus soft procedural; schools via boids.
Signature/hard parts: Cephalopod arms (IK chains); jellyfish bell pulsation and translucency.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Reynolds, Flocks, Herds and Schools: A Distributed Behavioral Model (SIGGRAPH 1987) (`reynolds-1987`) | paper | paper; many open ports | n/a | 1987 (Crossref) | boids: separation, alignment, cohesion for flocks, schools, herds | port | https://doi.org/10.1145/37402.37406 |
| closed-chain-ik-js (`closed-chain-ik`) | library | Apache-2.0 | JS (three.js) | tag v0.0.7, last commit 2026-12-06 (npm 0.0.3, 2023-05) | general IK solver incl. closed chains, joint limits; legs, tentacles, mech rigs | wrap | https://github.com/gkjohnson/closed-chain-ik-js |
| Smithsonian 3D Digitization (Open Access) (`smithsonian-3d`) | dataset | CC0 for items marked CC0 | glTF/OBJ | live, ~3,500 CC0 models | scanned specimens and artefacts (fossils, animals, cultural objects) for proportion checks or direct source | source | https://3d.si.edu/cc0 |

### octopus — Octopus
Method: `generator` (+ `rigged`); Mantle + 8 tapered arm chains with suckers; arms driven by IK/noise.
Signature/hard parts: Many-joint arms cheap at runtime.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| closed-chain-ik-js (`closed-chain-ik`) | library | Apache-2.0 | JS (three.js) | tag v0.0.7, last commit 2026-12-06 (npm 0.0.3, 2023-05) | general IK solver incl. closed chains, joint limits; legs, tentacles, mech rigs | wrap | https://github.com/gkjohnson/closed-chain-ik-js |
| Fullik (FABRIK port, Aristidou & Lasenby 2011) (`fullik`) | library | MIT | JS (three.js) | last commit 2025-05-17 | FABRIK chain IK with constraints, multi-chain structures | port | https://github.com/lo-th/fullik |

### jellyfish — Jellyfish
Method: `shader` (+ `generator`); Bell from a revolved profile, tentacles as strips; pulsing and drift in the vertex shader.
Signature/hard parts: Translucent sorting.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |

### insects — Insects and small creatures
Method: `generator` (+ `rigged`); Arthropod generator (segments, 6/8 legs, wings, antennae); tripod/wave gaits via leg IK; snail/worm via serpent generator; firefly as shader.
Signature/hard parts: Many legs with ground contact; wing flap at high frequency (shader).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Hecker et al., Real-time Motion Retargeting to Highly Varied User-Created Morphologies (SIGGRAPH 2008, TOG 27(3):27) (`hecker-2008`) | paper | paper (no code) | n/a | 2008 | Spore: semantic animation + IK retarget to any limb count; creature creator | reference | https://doi.org/10.1145/1360612.1360626 |
| closed-chain-ik-js (`closed-chain-ik`) | library | Apache-2.0 | JS (three.js) | tag v0.0.7, last commit 2026-12-06 (npm 0.0.3, 2023-05) | general IK solver incl. closed chains, joint limits; legs, tentacles, mech rigs | wrap | https://github.com/gkjohnson/closed-chain-ik-js |
| Johansen, Automated Semi-Procedural Animation for Character Locomotion (MSc thesis, Aarhus, 2009) (`johansen-2009`) | paper | thesis; Unity Locomotion System code (unverified licence) | C# (Unity) | 2009 (unverified) | foot placement + gait blending for any leg count on uneven ground | reference | https://runevision.com/multimedia/unity/locomotion/ |
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Smithsonian 3D Digitization (Open Access) (`smithsonian-3d`) | dataset | CC0 for items marked CC0 | glTF/OBJ | live, ~3,500 CC0 models | scanned specimens and artefacts (fossils, animals, cultural objects) for proportion checks or direct source | source | https://3d.si.edu/cc0 |

### worm — Worm
Method: `generator`; Serpent generator preset with peristaltic wave.
Signature/hard parts: None significant.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Miller, The Motion Dynamics of Snakes and Worms (SIGGRAPH 1988) (`miller-1988`) | paper | paper (no code) | n/a | 1988 (Crossref) | mass-spring travelling-wave locomotion for limbless bodies | port | https://doi.org/10.1145/378456.378508 |

### firefly — Firefly
Method: `shader`; Points/sprites with glow and swarm motion; mesh only at close LOD.
Signature/hard parts: Bloom budget.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Reynolds, Flocks, Herds and Schools: A Distributed Behavioral Model (SIGGRAPH 1987) (`reynolds-1987`) | paper | paper; many open ports | n/a | 1987 (Crossref) | boids: separation, alignment, cohesion for flocks, schools, herds | port | https://doi.org/10.1145/37402.37406 |

### prehistoric — Prehistoric
Method: `rigged` (+ `generator`); Quadruped/biped generator presets from skeletal proportions; fossil scans as proportion check.
Signature/hard parts: Up-to-date anatomy (feathered raptors, sauropod neck posture).

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Smithsonian 3D Digitization (Open Access) (`smithsonian-3d`) | dataset | CC0 for items marked CC0 | glTF/OBJ | live, ~3,500 CC0 models | scanned specimens and artefacts (fossils, animals, cultural objects) for proportion checks or direct source | source | https://3d.si.edu/cc0 |
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Quaternius packs (Universal Animation Library 1/2, Universal Base Characters, Modular Outfits, Animated Animals, Dinosaurs) (`quaternius`) | asset-pack | CC0 per pack page (some kits QAL: check each) | glTF/FBX/Blend | active (UAL2 reported 2026-02) | low-poly characters on one retargetable rig + 130+ animations; farm animals, dinosaurs | source | https://quaternius.com/packs/universalanimationlibrary.html |
| D&D System Reference Document 5.2.1 (`dnd-srd-5-2`) | book | CC BY 4.0 | text | v5.2.1 (SRD 5.2 April 2025) | species (elf, dwarf, orc, halfling...), monster sizes and descriptions (undead, dragons, golems, mimic...) | reference | https://www.dndbeyond.com/srd |

### mythical — Mythical
Method: `rigged` (+ `generator`); Compose body-plan generators (Spore-style): griffin = bird front + feline rear; hydra = quadruped + N necks; dragon = quadruped + wings; minotaur = humanoid + bull head.
Signature/hard parts: Retargeting gaits to composite morphologies (Hecker 2008); wing membranes.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Hecker et al., Real-time Motion Retargeting to Highly Varied User-Created Morphologies (SIGGRAPH 2008, TOG 27(3):27) (`hecker-2008`) | paper | paper (no code) | n/a | 2008 | Spore: semantic animation + IK retarget to any limb count; creature creator | reference | https://doi.org/10.1145/1360612.1360626 |
| D&D System Reference Document 5.2.1 (`dnd-srd-5-2`) | book | CC BY 4.0 | text | v5.2.1 (SRD 5.2 April 2025) | species (elf, dwarf, orc, halfling...), monster sizes and descriptions (undead, dragons, golems, mimic...) | reference | https://www.dndbeyond.com/srd |
| Racinet, Le Costume historique (6 vols, Firmin-Didot 1888) (`racinet-1888`) | book | public domain (author d. 1893); check rights of each scan | scans (Smithsonian Libraries, BLB Karlsruhe) | 1888 | 500 colour plates: dress, armour, arms, furniture of all periods and many cultures | reference | https://library.si.edu/digital-library/book/lecostumehistori03raci |
| UniRig (VAST-AI, "One Model to Rig Them All") (`unirig`) | tool | MIT | Python (GPU) | last commit 2026-06-04 | automatic skeleton + skinning for any mesh (humans, animals, creatures) | wrap | https://github.com/VAST-AI-Research/UniRig |

### monsters — Monsters
Method: `rigged` (+ `generator`); Mixed: golem as rock-part kit on a humanoid rig, giant-spider via arthropod generator, werewolf via humanoid with digitigrade legs, mimic as one-off, slime as shader/simulation.
Signature/hard parts: Each is a different body plan; keep one rig family per plan.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| D&D System Reference Document 5.2.1 (`dnd-srd-5-2`) | book | CC BY 4.0 | text | v5.2.1 (SRD 5.2 April 2025) | species (elf, dwarf, orc, halfling...), monster sizes and descriptions (undead, dragons, golems, mimic...) | reference | https://www.dndbeyond.com/srd |
| Hecker et al., Real-time Motion Retargeting to Highly Varied User-Created Morphologies (SIGGRAPH 2008, TOG 27(3):27) (`hecker-2008`) | paper | paper (no code) | n/a | 2008 | Spore: semantic animation + IK retarget to any limb count; creature creator | reference | https://doi.org/10.1145/1360612.1360626 |
| TRELLIS.2 (Microsoft) (`trellis-2`) | tool | MIT (code); check weights card | Python (GPU) | last commit 2026-06-05 | image-to-3D for one-off creatures/characters before auto-rigging | wrap | https://github.com/microsoft/TRELLIS.2 |
| UniRig (VAST-AI, "One Model to Rig Them All") (`unirig`) | tool | MIT | Python (GPU) | last commit 2026-06-04 | automatic skeleton + skinning for any mesh (humans, animals, creatures) | wrap | https://github.com/VAST-AI-Research/UniRig |
| KayKit Character packs (Kay Lousberg) (`kaykit`) | asset-pack | CC0 | glTF/FBX | Adventurers 1.0 (2023-09) | chunky stylized adventurers, skeletons; modular weapons/props | source | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 |

### slime — Slime
Method: `shader` (+ `simulation`); SDF/metaball or shape-matching soft body; wobble in a vertex shader.
Signature/hard parts: Volume preservation on squash.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| D&D System Reference Document 5.2.1 (`dnd-srd-5-2`) | book | CC BY 4.0 | text | v5.2.1 (SRD 5.2 April 2025) | species (elf, dwarf, orc, halfling...), monster sizes and descriptions (undead, dragons, golems, mimic...) | reference | https://www.dndbeyond.com/srd |

### mimic — Mimic
Method: `one-off` (+ `rigged`); Chest prop with a hinged lid jaw, teeth and tongue; a few bones.
Signature/hard parts: None significant.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| D&D System Reference Document 5.2.1 (`dnd-srd-5-2`) | book | CC BY 4.0 | text | v5.2.1 (SRD 5.2 April 2025) | species (elf, dwarf, orc, halfling...), monster sizes and descriptions (undead, dragons, golems, mimic...) | reference | https://www.dndbeyond.com/srd |
| TRELLIS.2 (Microsoft) (`trellis-2`) | tool | MIT (code); check weights card | Python (GPU) | last commit 2026-06-05 | image-to-3D for one-off creatures/characters before auto-rigging | wrap | https://github.com/microsoft/TRELLIS.2 |

### alien-creatures — Alien creatures
Method: `generator` (+ `rigged`); Random but valid body plans from the generators (Spore creature creator idea) seeded per creature.
Signature/hard parts: Readable silhouettes from random graphs; animation for unknown morphologies.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Hecker et al., Real-time Motion Retargeting to Highly Varied User-Created Morphologies (SIGGRAPH 2008, TOG 27(3):27) (`hecker-2008`) | paper | paper (no code) | n/a | 2008 | Spore: semantic animation + IK retarget to any limb count; creature creator | reference | https://doi.org/10.1145/1360612.1360626 |
| Wampler & Popovic, Optimal Gait and Form for Animal Locomotion (SIGGRAPH 2009) (`wampler-2009`) | paper | paper (no code) | n/a | 2009 (Crossref) | gait synthesis for arbitrary quadrupeds/bipeds by optimisation | reference | https://doi.org/10.1145/1531326.1531366 |
| UniRig (VAST-AI, "One Model to Rig Them All") (`unirig`) | tool | MIT | Python (GPU) | last commit 2026-06-04 | automatic skeleton + skinning for any mesh (humans, animals, creatures) | wrap | https://github.com/VAST-AI-Research/UniRig |
| closed-chain-ik-js (`closed-chain-ik`) | library | Apache-2.0 | JS (three.js) | tag v0.0.7, last commit 2026-12-06 (npm 0.0.3, 2023-05) | general IK solver incl. closed chains, joint limits; legs, tentacles, mech rigs | wrap | https://github.com/gkjohnson/closed-chain-ik-js |

### australia — Australia
Method: `rigged` (+ `generator`); Kangaroo (hopping biped) and koala (climber) presets.
Signature/hard parts: Hopping gait with tail balance.

| Ref | Kind | Licence | Runtime/lang | Status (last release/commit, date) | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| PhyloPic silhouettes (`phylopic`) | dataset | per image: CC0 / PDM / CC BY (filter by licence) | SVG/PNG + API v2 | live | side-view silhouettes for almost every animal taxon: proportions for generators | reference | https://www.phylopic.org/articles/image-usage |
| Muybridge, Animal Locomotion (1887) (`muybridge-1887`) | book | public domain | plates (scans on Wikimedia Commons, LoC) | 1887 | photo sequences of human and animal gaits (horse, dog, cat, birds, elephant...) for keyframe reference | reference | https://en.wikipedia.org/wiki/Animal_Locomotion |

## New scene-scale assets

Composites for a new `populations` group (ids checked against all five tree files and the live inventory: none exist).

- `crowd-street` — Street crowd — layout + simulation — Pedestrians on a navmesh with DetourCrowd steering; instanced skinned crowd-figures, LOD by distance. Uses: adult, child, tourist, worker, crowd-figure. Variants: plaza, sidewalk, station, festival. Refs: recast-navigation-js, instanced-mesh, yuka.
- `stadium-crowd` — Stadium spectators — layout + shader — Seat-grid placement + VAT/instanced idle/cheer loops; impostors beyond 50 m. Uses: crowd-figure, athlete, adult. Variants: football, concert, arena. Refs: instanced-mesh, quaternius.
- `army-formation` — Army formation by era — layout + simulation — Formation templates (phalanx, testudo, shield wall, line, column, wedge) with rank-based unit kits; offset-pursuit steering keeps slots. Uses: roman-soldier, knight, viking, samurai, archer, soldier, horse. Variants: phalanx, legion, feudal host, napoleonic line, samurai army. Refs: 0ad, aoe2-architecture, yuka, instanced-mesh.
- `village-population` — Village population by era and culture — layout — Role table per culture (farmer, smith, priest, guard, children, elders) placed by building function and daily schedule. Uses: peasant, monk, royalty, child, adult, chicken, cow, dog. Variants: medieval Europe, Edo Japan, Ancient Egypt, Norse, Wild West. Refs: 0ad, racinet-1888, hottenroth-1884, recast-navigation-js.
- `market-crowd` — Market crowd — layout — Stall-centred clusters of buyers/sellers with idle and haggle loops; culture set picks outfits. Uses: peasant, adult, worker, donkey, camel. Variants: medieval, bazaar, modern farmers market. Refs: recast-navigation-js, yuka.
- `royal-procession` — Royal procession / parade — layout — Ordered column along a path: guards, banner bearers, royalty on horse or litter, spectators either side. Uses: royalty, knight, soldier, horse, crowd-figure. Variants: coronation, triumph, festival parade. Refs: yuka, racinet-1888.
- `herd-grazing` — Grazing herd — layout + simulation — Boids with grazing/alert states; leader-follower for migration. Uses: cow, sheep, goat, zebra, wildebeest, deer. Variants: pasture, savanna migration, reindeer. Refs: reynolds-1987, yuka.
- `waterhole-savanna` — Savanna waterhole — layout — Species mix by role (grazers, predators, scavengers, birds) with distance rules around water. Uses: elephant, giraffe, zebra, wildebeest, lion, hyena, vulture, flamingo. Variants: dry season, wet season. Refs: reynolds-1987, phylopic.
- `farmyard-livestock` — Farmyard livestock — layout — Pens and free-range areas filled by species with idle/peck/graze loops. Uses: chicken, duck-goose, pig, cow, sheep, horse, dog, cat. Variants: European farm, homestead, Asian rice farm. Refs: quaternius.
- `bird-flock` — Bird flock — simulation + shader — Boids on GPU, wing flap in the vertex shader; murmuration and V-formation presets. Uses: pigeon, seagull, crow, songbird. Variants: murmuration, V-formation, city pigeons. Refs: reynolds-1987, wu-2003.
- `fish-school` — Fish school — simulation + shader — Boids + vertex-shader swim; bait-ball and predator-avoid presets. Uses: fish, koi, shark, dolphin. Variants: reef, open ocean, koi pond. Refs: reynolds-1987.
- `insect-swarm` — Insect swarm — simulation + shader — Point/instance swarm with noise fields; fireflies glow. Uses: bee, firefly, butterfly, dragonfly, ant. Variants: bee hive, firefly meadow, ant trail. Refs: reynolds-1987.
- `dungeon-encounter` — Dungeon encounter group — layout — Monster groups by challenge budget (SRD-style) placed in rooms with patrol paths. Uses: skeleton, zombie, goblin, orc, slime, mimic, giant-spider. Variants: crypt, goblin cave, dragon lair. Refs: dnd-srd-5-2, recast-navigation-js.
- `monster-horde` — Monster horde — layout + simulation — Large instanced mob with flow-field movement toward a target. Uses: zombie, skeleton, orc, goblin. Variants: zombie wave, orc army. Refs: instanced-mesh, recast-navigation-js.

## Eras and cultures

How to keep a set consistent (from the 0 A.D. repo, checked, and AoE II):
- **Culture set** = era x region. It fixes palette, fabric patterns, silhouette rules, and a parts list per slot: body outfit, head/hair, helmet/headwear, shield, weapon_R/weapon_L, cloak, footwear. 0 A.D. actor files do exactly this: one body mesh + props at named attach points (`head`, `helmet`, `shield_arm`, `weapon_R`) + weighted texture variant groups (`frequency`).
- **Unit roles** are shared across cultures (0 A.D.: `template_unit_infantry_melee_spearman`, cavalry_javelineer, infantry_archer, champion, hero; civilians: female citizen, priest, trader), each culture overrides the visuals: `parent="civ/athen|hoplite|template_unit_infantry_melee_spearman"` mixes role + culture.
- **Ranks** `_b/_a/_e` (basic/advanced/elite) are visual upgrades of the same unit: more armour, better helmet. Use the same for knight foot/mounted/templar style variants.
- **Shared visual families**: AoE II groups civilisations into ~10 architecture sets and gives each civ 1-2 unique units; do the same for characters: one base set per region (e.g. Western European) and a few unique units per culture, so 30+ cultures cost ~10 kits.
- **Sources per set**: Racinet/Hottenroth plates for silhouettes and colours; Met/Rijksmuseum CC0 objects for real armour and weapon dimensions; Vinkhuijzen for regiment colours; SRD 5.2 (CC BY 4.0) for fantasy race traits.

| id | Era / culture | Region | Period | What makes it recognisable | Refs |
|---|---|---|---|---|---|
| `stone-age` | Stone Age | Global | c. 40,000-3,000 BC | Hide and fur wraps, bone/stone tools, no metal; bare feet or hide wraps. | smithsonian-3d, met-open-access |
| `ancient-egypt` | Ancient Egypt | Nile valley | c. 3100-30 BC | White linen kilts and sheath dresses, broad collars, nemes headdress, kohl; bronze khopesh, wicker shields. | racinet-1888, hottenroth-1884, met-open-access |
| `classical-greece` | Classical and Hellenistic Greece | Aegean, Macedonia, Ptolemaic Egypt, Seleucid Asia | c. 500-30 BC | Chiton/himation, Corinthian/pilos helmets, aspis shields, linothorax; 0 A.D. has athen, spart, mace, ptol, sele sets. | 0ad, racinet-1888, met-open-access |
| `roman` | Roman Republic and Empire | Mediterranean | c. 509 BC-AD 476 | Tunic + segmented or mail armour, scutum, gladius, pilum; toga for civilians; red/white palette. | 0ad, racinet-1888, hottenroth-1884 |
| `celtic-iron-age` | Celtic and Germanic Iron Age | Gaul, Britain, Iberia, Germania | c. 500 BC-AD 100 | Checked wool trousers and cloaks, torcs, oval shields, long swords; 0 A.D. brit, gaul, iber, Germans (R28). | 0ad, hottenroth-1884 |
| `ancient-east` | Achaemenid Persia, Mauryan India, Kush, Carthage, Han China | West, South and East Asia, Nile, North Africa | c. 550 BC-AD 220 | Distinct non-European ancient sets with researched clothing and arms; 0 A.D. pers, maur, kush, cart, han. | 0ad, met-open-access |
| `norse` | Viking Age | Scandinavia, North Atlantic | c. 793-1066 | Wool tunics, round shields, spangenhelm (no horns), axes and spears; muted natural dyes. | racinet-1888, hottenroth-1884, met-open-access |
| `high-medieval-europe` | High and Late Medieval Western Europe | Western Europe | c. 1000-1500 | Mail to plate progression, surcoats with heraldry, great helm then bascinet; peasants in tunic and hood; monks in habits. | racinet-1888, met-open-access, aoe2-architecture, rijksmuseum |
| `feudal-japan` | Feudal Japan | Japan | c. 1185-1868 | Lamellar o-yoroi then tosei-gusoku, kabuto with maedate, katana/naginata/yumi; kimono and hakama for civilians. | met-open-access, racinet-1888, aoe2-architecture |
| `medieval-middle-east` | Medieval Middle East and Ottoman | Middle East, North Africa, Anatolia | c. 750-1700 | Turbans and kaftans, mail and lamellar, conical helmets, sabres, composite bows. | racinet-1888, met-open-access, aoe2-architecture |
| `mesoamerica` | Mesoamerica | Central Mexico, Maya region | c. 1200-1521 | Cotton armour (ichcahuipilli), feathered shields, macuahuitl, jaguar/eagle warrior suits. | racinet-1888, aoe2-architecture, met-open-access |
| `age-of-sail` | Age of Sail and Golden Age of Piracy | Atlantic, Caribbean | c. 1650-1730 | Tricorn hats, long coats, breeches, cutlass and flintlock; naval uniforms emerging. | rijksmuseum, vinkhuijzen, racinet-1888 |
| `uniforms-18-19c` | 18th-19th century uniforms | Europe and colonies | c. 1700-1910 | Regiment-coded uniform colours, shakos and bicornes, muskets/rifles; the Vinkhuijzen plates give exact colours per regiment. | vinkhuijzen, racinet-1888 |
| `american-old-west` | American Old West | North America | c. 1850-1900 | Stetson hats, vests, denim/wool trousers, gunbelts, boots; native nations need their own sets. | met-open-access, vinkhuijzen |
| `modern` | Modern civilian and service | Global | 1950-present | Real-world uniforms (police, fire, medical, hi-vis) and casual wear; body proportions from ANSUR II (CAESAR is paid, not usable). | ansur-ii, anny-2025, caesar |
| `high-fantasy` | High fantasy races | Fictional | n/a | SRD species and monster descriptions give size classes and traits; keep each race on a culture set (elves: flowing, organic; dwarves: heavy, geometric; orcs: crude, spiked). | dnd-srd-5-2, kaykit, quaternius |

## All references

| id | Name | Kind | Licence | Use | URL |
|---|---|---|---|---|---|
| `0ad` | 0 A.D. (Wildfire Games) | asset-pack | code GPL-2.0+; art CC BY-SA 3.0 | reference | https://github.com/0ad/0ad |
| `100style` | 100STYLE (Mason, Starke, Komura 2022) | dataset | CC BY 4.0 | source | https://ianxmason.github.io/100style/ |
| `anny-2025` | Anny body model (NAVER LABS Europe, arXiv 2511.03589, 2025) | library | code Apache-2.0; data CC0 (from MPFB2) | port | https://github.com/naver/anny |
| `ansur-ii` | ANSUR II anthropometric survey (US Army, 2012) | dataset | US government public release (no licence stated) | reference | https://www.openlab.psu.edu/ansur2/ |
| `aoe2-architecture` | Age of Empires II: civilisations and shared architecture sets | book | game design reference (fan wikis; not a licence to copy) | reference | https://ageofempires.fandom.com/wiki/Architecture |
| `bodyparts3d` | BodyParts3D (DBCLS) | dataset | CC BY 4.0 (since 2025-02-27; older releases CC BY-SA 2.1 JP) | source | https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html |
| `caesar` | CAESAR 3D anthropometry (SAE / AFRL, 2002) | dataset | paid licence (SAE; WEAR resells US data at EUR 1,095) | avoid | https://saemobilus.sae.org/content/RR-017 |
| `charmorph` | CharMorph | tool | code GPL-3.0; per-character data licences (some AGPL) | reference | https://github.com/Upliner/CharMorph |
| `closed-chain-ik` | closed-chain-ik-js | library | Apache-2.0 | wrap | https://github.com/gkjohnson/closed-chain-ik-js |
| `cmu-mocap` | CMU Graphics Lab Motion Capture Database | dataset | "free for all uses" (CMU text); cgspeed BVH conversion adds no restrictions | source | https://mocap.cs.cmu.edu/ |
| `dnd-srd-5-2` | D&D System Reference Document 5.2.1 | book | CC BY 4.0 | reference | https://www.dndbeyond.com/srd |
| `flame-2023-open` | FLAME 2023 Open (MPI-IS) | dataset | FLAME 2023 Open: CC BY 4.0 + no porn/deepfake clause; all other FLAME versions non-commercial | wrap | https://flame.is.tue.mpg.de/modellicense.html |
| `fullik` | Fullik (FABRIK port, Aristidou & Lasenby 2011) | library | MIT | port | https://github.com/lo-th/fullik |
| `garmentcode` | GarmentCode (Korosteleva & Sorkine-Hornung, SIGGRAPH Asia 2023) | library | MIT | port | https://github.com/maria-korosteleva/GarmentCode |
| `gltf-skins` | glTF 2.0 skins, morph targets and animation | spec | CC-BY-4.0 | port | https://github.com/KhronosGroup/glTF |
| `hecker-2008` | Hecker et al., Real-time Motion Retargeting to Highly Varied User-Created Morphologies (SIGGRAPH 2008, TOG 27(3):27) | paper | paper (no code) | reference | https://doi.org/10.1145/1360612.1360626 |
| `holden-2020` | Holden et al., Learned Motion Matching (SIGGRAPH 2020) + Motion-Matching code | paper | code MIT | port | https://github.com/orangeduck/Motion-Matching |
| `hottenroth-1884` | Hottenroth, Trachten, Haus-, Feld- und Kriegsgeraetschaften der Voelker alter und neuer Zeit (1884-1891) | book | public domain (1884-1891); scan host unverified | reference | https://www.europeana.eu/en/search?query=Hottenroth%20Trachten |
| `hy-motion` | HY-Motion 1.0 (Tencent Hunyuan) | tool | Tencent community licence; excludes EU, UK, South Korea | avoid | https://github.com/Tencent-Hunyuan/HY-Motion-1.0 |
| `ict-facekit` | ICT FaceKit (USC ICT) | dataset | MIT | port | https://github.com/ICT-VGL/ICT-FaceKit |
| `instanced-mesh` | @three.ez/instanced-mesh (InstancedMesh2) | library | MIT | wrap | https://github.com/agargaro/instanced-mesh |
| `johansen-2009` | Johansen, Automated Semi-Procedural Animation for Character Locomotion (MSc thesis, Aarhus, 2009) | paper | thesis; Unity Locomotion System code (unverified licence) | reference | https://runevision.com/multimedia/unity/locomotion/ |
| `kaykit` | KayKit Character packs (Kay Lousberg) | asset-pack | CC0 | source | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 |
| `kimodo` | Kimodo text-to-motion (NVIDIA) | tool | code Apache-2.0; weights NVIDIA Open Model License; training data BONES-SEED licence gated (unverified) | wrap | https://github.com/nv-tlabs/kimodo |
| `mannequin-js` | mannequin.js | library | GPL-3.0 | reference | https://github.com/boytchev/mannequin.js |
| `mb-lab` | MB-Lab (ManuelbastioniLAB fork) | tool | code GPL-3.0; mesh/data AGPL-3.0 | avoid | https://github.com/animate1978/MB-Lab |
| `mdm-2022` | Tevet et al., Human Motion Diffusion Model (ICLR 2023) | paper | code MIT; model needs SMPL + HumanML3D/AMASS (non-commercial) | avoid | https://github.com/GuyTevet/motion-diffusion-model |
| `met-open-access` | The Met Open Access (incl. Arms and Armor, Costume Institute) | dataset | CC0 | reference | https://www.metmuseum.org/hubs/open-access |
| `mhr` | Momentum Human Rig (Meta) | library | Apache-2.0 | reference | https://github.com/facebookresearch/MHR |
| `miller-1988` | Miller, The Motion Dynamics of Snakes and Worms (SIGGRAPH 1988) | paper | paper (no code) | port | https://doi.org/10.1145/378456.378508 |
| `mixamo` | Mixamo (Adobe) | tool | Adobe terms: use in projects OK, no redistribution of raw character/animation files | avoid | https://www.mixamo.com/ |
| `mpfb2` | MPFB2 (MakeHuman plugin for Blender) | tool | code GPL-3.0; assets CC0 1.0 | wrap | https://github.com/makehumancommunity/mpfb2 |
| `muybridge-1887` | Muybridge, Animal Locomotion (1887) | book | public domain | reference | https://en.wikipedia.org/wiki/Animal_Locomotion |
| `phylopic` | PhyloPic silhouettes | dataset | per image: CC0 / PDM / CC BY (filter by licence) | reference | https://www.phylopic.org/articles/image-usage |
| `quaternius` | Quaternius packs (Universal Animation Library 1/2, Universal Base Characters, Modular Outfits, Animated Animals, Dinosaurs) | asset-pack | CC0 per pack page (some kits QAL: check each) | source | https://quaternius.com/packs/universalanimationlibrary.html |
| `racinet-1888` | Racinet, Le Costume historique (6 vols, Firmin-Didot 1888) | book | public domain (author d. 1893); check rights of each scan | reference | https://library.si.edu/digital-library/book/lecostumehistori03raci |
| `recast-navigation-js` | recast-navigation-js (Recast/Detour WASM) | library | MIT | wrap | https://github.com/isaac-mason/recast-navigation-js |
| `reynolds-1987` | Reynolds, Flocks, Herds and Schools: A Distributed Behavioral Model (SIGGRAPH 1987) | paper | paper; many open ports | port | https://doi.org/10.1145/37402.37406 |
| `rijksmuseum` | Rijksmuseum data services | dataset | CC0 (images and metadata) | reference | https://data.rijksmuseum.nl/ |
| `smal` | SMAL animal model (MPI-IS) | dataset | non-commercial only; no redistribution | avoid | https://smal.is.tue.mpg.de/license.html |
| `smithsonian-3d` | Smithsonian 3D Digitization (Open Access) | dataset | CC0 for items marked CC0 | source | https://3d.si.edu/cc0 |
| `smpl-x` | SMPL / SMPL-X (MPI-IS) | dataset | non-commercial research only; no redistribution; commercial via Meshcapade | avoid | https://smpl-x.is.tue.mpg.de/modellicense.html |
| `soma-x` | SOMA-X (NVIDIA) | library | Apache-2.0 | reference | https://github.com/NVlabs/SOMA-X |
| `synty` | Synty POLYGON packs | asset-pack | paid EULA: no sharing for re-use by third parties | avoid | https://syntystore.com/pages/licences-overview |
| `three-skeletonutils` | three.js SkeletonUtils.retargetClip + CCDIKSolver | library | MIT | wrap | https://github.com/mrdoob/three.js/blob/dev/examples/jsm/utils/SkeletonUtils.js |
| `three-vrm` | @pixiv/three-vrm (+ three-vrm-animation) | library | MIT | wrap | https://github.com/pixiv/three-vrm |
| `trellis-2` | TRELLIS.2 (Microsoft) | tool | MIT (code); check weights card | wrap | https://github.com/microsoft/TRELLIS.2 |
| `unirig` | UniRig (VAST-AI, "One Model to Rig Them All") | tool | MIT | wrap | https://github.com/VAST-AI-Research/UniRig |
| `urdf-loaders` | urdf-loaders | library | Apache-2.0 | wrap | https://github.com/gkjohnson/urdf-loaders |
| `vinkhuijzen` | NYPL Vinkhuijzen collection of military uniforms | dataset | public domain in US (NYPL); other countries undetermined | reference | https://digitalcollections.nypl.org/collections/the-vinkhuijzen-collection-of-military-uniforms |
| `vrm-1` | VRM 1.0 (VRMC_vrm and related glTF extensions) | spec | spec licence not stated on page (unverified); UniVRM code MIT | port | https://github.com/vrm-c/vrm-specification |
| `wampler-2009` | Wampler & Popovic, Optimal Gait and Form for Animal Locomotion (SIGGRAPH 2009) | paper | paper (no code) | reference | https://doi.org/10.1145/1531326.1531366 |
| `wu-2003` | Wu & Popovic, Realistic Modeling of Bird Flight Animations (SIGGRAPH 2003) | paper | paper (no code) | reference | https://doi.org/10.1145/882262.882360 |
| `yuka` | Yuka game AI | library | MIT | wrap | https://github.com/Mugen87/yuka |
| `z-anatomy` | Z-Anatomy | dataset | licence in external Z-LICENSE doc (unverified; historically CC BY-SA 4.0) | reference | https://github.com/Z-Anatomy/Models-of-human-anatomy |
