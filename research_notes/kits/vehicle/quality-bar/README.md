# Vehicle kit quality bar (2026-12-18)

Target sheet for approval: https://claude.ai/artifact/Y5J6Eyna2Cj6jfuoCBgDJA (page source: target-sheet.html, images from the lineup).
Lineup image: https://files.threepipe.org/p/asset-factory/kits/vehicle/quality-bar/lineup.png

- compare.html + render.mjs: same light, camera and ground for every model; front, rear, wireframe; counts read in the page.
  Run on the GPU host: folder with compare.html, `three` linked to a three.js checkout, `kit/` (cases.json, buggy.glb, truck.glb
  from the vehicle sheet, LOD0), `refs/` (below); `node render.mjs . ./lineup.png 8851 [rows]`.
- stats.mjs (triangles, draw calls, materials, textures, size), parts.mjs (triangles per node), prop.mjs (wheelbase, wheel
  diameter, overhangs): `node <script> <file.glb>`; need @gltf-transform/core and /extensions resolvable.

References (not committed; fetch again):
- Kenney Starter Kit Racing (models CC0 per README): cdn.jsdelivr.net/gh/KenneyNL/Starter-Kit-Racing@main/models/vehicle-*.glb + Textures/colormap.png
- KayKit City Builder Bits 1.0 (CC0): cdn.jsdelivr.net/gh/KayKit-Game-Assets/KayKit-City-Builder-Bits-1.0@main/addons/kaykit_city_builder_bits/Assets/gltf/car_*.gltf
- Khronos ToyCar (CC0) and CarConcept (CC-BY-4.0): from the threepipe catalog (khronos/ToyCar, khronos/CarConcept)
- threepipe sedan (CC-BY-4.0): files.threepipe.org/p/ssgi-worlds/props/sedan/sedan-lod0.glb

Findings: truck LOD0 199,492 triangles, 72% tyre tread; engine 10.6k hidden under the bonnet; 36 draw calls, no UVs, no
materials. KayKit sedan 1,222 triangles (53% body shell, 12% per wheel), 1 material, 1024 px gradient atlas.
Truck wheelbase 3.75 wheel diameters, overhangs 16%/16% (equal).
