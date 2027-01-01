# Age of Internet • the first garage, 1975

Start with one place a player can recognise on the map and inspect down to the keys on the workbench. The same spot in a new game should feel like another owner's garage. Returning to a save should bring back the same building.

[Source pictures and game cameras](https://files.threepipe.org/p/age-of-internet/concept-art/index.html) · [Garage](https://files.threepipe.org/p/age-of-internet/concept-art/single/garage.jpg) · [Desks](https://files.threepipe.org/p/age-of-internet/concept-art/single/desks.jpg) · [Starting plot](https://files.threepipe.org/p/age-of-internet/concept-art/single/land.jpg)

## Phase 1 • Photographic references and workshop

**Current status.** The existing garage, terminal and bench are geometry studies. [Reference set v1](https://files.threepipe.org/p/age-of-internet/references/v1/index.html) includes the garage, 12 construction sheets and the game cameras. Work on the computer first. Reopen the relevant numbered step before each pass, record the mismatch and adjust the next pass before building it.

**Computer comparison.** The desks screenshot establishes placement. For proportions and wear prefer the large view on sheet 01 over inconsistent details on 02–04. Preserve the full sheet in the reference pane. Use only its left 965 × 1024 region for the wipe, centred without stretching. Keep world 1984, equipment crt-1 and LOD 3 fixed. Reset restores the lens and light for recapture. Close-up dimensions are design choices in metres.

1. Start with the garage. Preserve the original footprint, facade layout and camera. Use the realistic miniature starting-plot concept to set the light, scale and material finish. Make a photorealistic close view of the garage at that camera before modelling.
2. For each asset, make a reference sheet with the hero view, matching views of the other sides, dimensions or scale cues, construction details and material close-ups. Identify which details are design choices. Resolve conflicting views before breaking the asset into parts. Repeat for the CRT, keyboard, bench and apple tree.
3. Put the source screenshot, photographic target and actual render side by side in the workshop. Include a reference wipe. Record the image revision, seed, camera, light and LOD so the comparison is repeatable. The source defines gameplay placement. The photographic target defines appearance.
4. Compare a single built seed against the target at the same framing. Record gaps in silhouette, construction, material response, wear, shadows and scale. Refine and capture again before expanding the family to 25 seeds. Record the review separately from automated test results.

## First playable view

Work on one garage, one desk and one computer together. Inspect them alone and assembled, using the same definitions. This catches oversized props, unreadable openings and blocked paths before building more families. Keep game-specific modules in this example. Use the generator contract in [generators](../../generators/README.md). Share proven parts with the city project through small modules, without requiring a separate city release or a game branch to run this page.

| Order | Deliverable | Evidence to advance |
| --- | --- | --- |
| 1 | Photographic targets, reference sheets and workshop comparison for the starting assets | The source and target are visible together before modelling. For existing studies, capture the current render beside them and list the gaps. |
| 2 | Art pass on a single seed using the versioned recipe and orbit view. Add the workbench, a working door, cutaway, wiring, meter, pressed seams, edge radii, labels and age from exposure. | Compare with the reference at the gameplay camera, then inspect all sides in raking light. Verify the CRT sits on the bench, the door clears it and the worker can reach it. |
| 3 | A second suburban lot, apple tree, garden edge, terrain and path. Check the 25-world grid, property locks and a side-by-side detail strip. | Each cell must reopen the same design from its link. Review the same 25 seeds in flat and afternoon light. Flag intersecting parts, repetition, floating props and unreadable silhouettes by seed. |
| 4 | Starting plot with HQ, stand, stock and scrap, a worker and a house | Follow one computer from assembly to display to sale. Reuse the model at each stop. Verify approach points, carrying poses, stock visibility and cable attachment. |
| 5 | Suburb, then full field | Match the source cameras. Verify the same lot at each distance and profile on desktop and phone before widening the catalog. |

## What a seed owns

1. Give each placed entity a persistent ID when created. Resolve a district palette from the world and district. Resolve each asset choice from version, world, persistent ID and a named property. Never draw from a shared stream in traversal order. Keep camera distance and frame time out of the recipe.
2. Keep the gameplay footprint, door threshold, interaction points, cable sockets and selection bounds fixed per archetype. Shape rules may change panel spacing, trim, roof pitch, glazing and ornaments within the envelope. At distant levels keep the palette, roof mass and entrance contrast.
3. Save the version, inputs and explicit player edits. Keep historical recipes or migrate their resolved choices when a table changes. Give carried equipment its own ID. Changing its parent must preserve the casing. Keep stock, upgrades, damage and door motion separate from appearance.
4. A recipe gives variety, not guaranteed uniqueness. Check repeated neighbours at gameplay size. Curate compatible regional finishes and reserve the player's colour and company signs for recognition.

## Production and performance

- Use metres, Y up, front +Z and a ground-centred pivot. Keep moving parts on real hinges. Assign material roles to let the game dress a shared component. Record origin, rights, intended era, bounds, anchors and measured costs for each reusable part.
- Use grammar rules for lot divisions, repeating bays and assemblies. Use fitted meshes for thin sheet metal, vents and controls. Author exceptional silhouettes such as the company roof sculptures separately. Inspect the existing city door, windows, furniture and planting for fit and rights before reuse.
- Start with manual LOD 3 for inspection, 2 for the base, 1 for suburbs and 0 for the field. Measure projected size and add hysteresis before automating transitions. Remove subpixel details first. Avoid rebuilding a neighbourhood when one prop changes.
- Instance identical parts, group static geometry by material and spatial cell, keep animated objects separate. Cache by geometry choices and detail, with bounded lifetime. Bake common variants only after profiling. Compare 1, 25 and 200 placements at a fixed viewport, device and seed. Record cold and warm build time, draw calls, triangles, texture memory and p95 frame time. Check repeated swaps release resources. Set budgets from those measurements.
- Seed tests cover replay, order independence, saved fixtures and unrelated property edits. Geometry tests cover finite vertices, fitting, anchors and detail reduction. Also inspect real renders at all four distances. A passing geometry test cannot judge the miniature finish.

## Inventory beyond the first plot

The 36 individual references include assemblies and people. The four layout pictures are camera checks. Track source IDs and parts separately so variants never inflate model counts.

| Family | References | Reuse |
| --- | --- | --- |
| Company and housing | Garage, headquarters, desks, stand, workers' house, house, flats, high-rise | Work surfaces, computer, stock, facade bays, doors, stairs |
| Town | Big Wheel, stadium, statue, radio tower, observatory, shops | Trusses, seats, lighting, signs, rotating assemblies |
| Public space | Pond garden, flower garden, cinema, café, red bridge, stone bridge | Garden perimeter, seating, carts, spans, path connections |
| Resources and people | Metal, wires, chips, resident at home, pedestrian | Depletion states, carry points, worker rig |
| Eleven businesses | Banana Bank, Burger Bling, Moose Motors, The Sock Exchange, Fish & Ships, The Daily Gossip, Cloud Nine Airlines, Rock Around the Clock, School of Hard Clocks, Fill Harmonic, Widget Works | Shared commercial parts with a distinct sign or roof silhouette for each business |

Keep a separate acceptance record for model quality, interaction and performance. The first workshop is a modelling test. Economy, networking, full-era simulation and the game HUD remain outside this change.

## Run the first workshop

After the root install, run `npm run build` and `npm run build:generators`, then `npm start`. Open [the local workshop](http://localhost:5173/examples/age-of-internet/index.html?seed=1984&lod=3&view=garage). Rebuild the generators after changing their sources. The page uses the same compiled ES module as a runtime generator. For a static build, include `generators/dist/` beside the examples and core.

- Select **25 worlds**. Choose the fifth garage to go from seed 1984 to 1988. Reload to check the selection. Switch detail from 3 to 0 and watch the triangle count.
- Select **Cutaway**, then **Computer**. Inspect the matching terminal on the bench and in isolation. The cutaway is an inspection mode. It does not animate a door or simulate a worker.
- Run `npm run test:unit -- tests/unit/age-of-internet.test.ts` for the seed fixture, independent equipment identity, geometry and fit checks.

The garage walls and props still use flat colours. The workshop applies image-generated surfaces to the terminal and oak bench at LOD 3. Device performance, neighbourhood constraints and integration with game saves still need review.

## Terminal review • 1984

1. Baseline at LOD 3 (9,852 triangles). The screen projects beyond the face. The case has straight sides, a single grille and no seam. The cursor is a dash. The solid keyboard floats above its slab and the lead is missing. Hard shadows, smooth yellow paint and empty glass flatten the study. The keyboard nearly clips at the bottom.
2. Surface pass. Use the ivory plastic in 01 for a tileable diffuse colour image and a matching scalar roughness image. Use the roughness grain at a fine bump scale. Add a separate workshop light reflection for glass. Keep shadows out of the colour map. Share maps across replays.
3. Construction pass. Use a hollow moulded front with a rolled lip so the glass can sit behind the rim. Carry one shell taper through the front and back. Recess the tube behind a stepped surround, narrow the top, split the vents, build two ribbed knobs, a pilot lamp, a thin stripe and a rear service plate. Rake the keyboard, stagger keys, add a teal return, rubber feet and the coiled lead. Preserve the equipment recipe and bench height.
4. Recapture with fixed framing, check rear and fit, then refine the biggest remaining mismatch before any expansion.

**First comparison.** The new silhouette reads, but the keyboard covers the plinth, the window catches only the top edge of the CRT and UVs smear around the mould. Separate the keyboard by 95 mm, lengthen the cable, unfold the lip UVs, move the reflection down and soften the hard shadows. Check the lower left on a phone. Repeat the old and new renders at the revised framing.

**Second comparison.** The window, return and keyboard gap are visible. The plinth still appears suspended. Move feet nearer the front, clear the cable from the bench plane, darken contact beneath both housings in the inspection view and widen the narrow-screen margin. Keep the comparison camera steady. Measure cable clearance and the complete footprint in tests.

### Capture record and next pass

[Compare in the workshop](https://files.threepipe.org/p/age-of-internet/references/v1/workshop/examples/age-of-internet/index.html?seed=1984&lod=3&view=computer&compare=1) · [Before](https://files.threepipe.org/p/age-of-internet/references/v1/renders/before.png) · [After](https://files.threepipe.org/p/age-of-internet/references/v1/renders/after.png) · [Rear](https://files.threepipe.org/p/age-of-internet/references/v1/renders/back.png) · [Inventory and hashes](https://files.threepipe.org/p/age-of-internet/references/v1/inventory.json)

- Both captures use reference v1, world 1984, crt-1, LOD 3, 1280 × 820 at 1×. Vertical FOV 16°, direction from focus (0.42, 0.365, 1), distance 2.64 m from (−0.018, 0.157, 0.069). Key from (−1, 1.7, 0.9), intensity 2.65, hemisphere 1.53, variance shadows. Use **Compare** and slide from Live 3D to Target. The slider does not affect the mesh.
- Generator v2 keeps recipe v1. The equipment colour choice drives the pilot light. The cursor is green. The keyboard and CRT share one assembly. The workshop applies the 25 cm ABS tile, linear roughness with a small bump contribution, reflection panorama and floor contact shading. Standalone generation supplies material roles and fallback colours. The floor shading belongs to this inspection setup.
- Visual review, 2 January 2027. The keyboard no longer blocks the stripe. The stepped rim now surrounds the glass and the case has feet. The reflection moves with the camera. Compared with 01 the specular highlight is too broad, the ageing is too even and the vents lack real depth. The rear sockets still need detail. The work is in progress.
- Automated checks are separate. Six tests cover recipe replay, identity, 100 garage builds, fit across four detail levels, keyboard lead clearance and finite attributes. The terminal is 16,064 triangles at LOD 3. Browser checks used software WebGL and a simulated phone viewport. No device performance claim.
- Before any wider seed review, reopen step 4. Check the vent openings and side seams at a grazing angle. Refine contact wear, socket detail and glass. Recapture the same framing and check on the bench at the game camera. Keep the rest of the garage and tree work in their own reference steps.

### Phase 1, step 4 continued • terminal, generator v3

Reopen the matching item after each capture. Preserve the original 1984 frame and v1 sheets. Do not add a second model or expand the seed gallery.

1. At a grazing angle, look for painted grille strips, an incomplete parting line and box-shaped ports. Replace close-up strips with chamfered openings and recessed backs. Test the slot and the web between two slots independently.
2. Compare the glass and ageing at that same framing. Keep the original ABS grain. Add a separately generated wear image, weighted by local handling areas, and replace the oversized window with a narrower photographic reflection. Keep camera motion visible in the reflection. Review the amber pilot, dark plastic and key edges together.
3. Inspect the same terminal alone, from the rear and installed at bench height, including the elevated game view. Record the visual gaps separately from test results. Retain the earlier capture, publish the new capture and revise the project inventory.

The pre-change rear view shows the side seam ending before both corners and square contacts in the round connector position. Carry the seam around the rear, turn a metal socket and screw heads, and keep the detachable power plug out so the socket remains inspectable. Preserve the rounded outer edges when opening the panels.

The new rear capture exposed a narrow lip outside the tapered shell. Use the tapered width for the top face boundary while keeping grille centres in metres. Verify the top closes at its curved shoulders. The red-brown case in raking light also needs more local contrast. Apply wear at the case corners, base, keyboard and controls in terminal space. The reflection should move when the terminal is orbited.

The second rear capture closes the top overhang. The smaller reflection moves with the camera, but the cursor bloom dominates and the keyboard still lacks edge highlights. Reduce spill, restore a little sheen to the key tops and add direct links for the profile, rear, bench and game inspections. Use the installed terminal under Workbench for both in-context views. Use the desks screenshot for orientation and scale, not as a calibrated lens.

### Bench fit • sheet 05

Review the existing study before changing it. The elevated view shows a full lower shelf across the knee space, metal legs and a blank top. Sheet 05 shows an open timber trestle on the left, three drawers and metal cup pulls on the right, a boarded back and a worn plank surface. Keep the outside dimensions 1.84 × 0.96 m with the surface 0.83 m above the garage floor. Keep the keyboard and screen centred over the open span. Keep the stool as a separate future family.

1. Capture the installed study next to the desks screenshot and sheet 05. Generate the aged oak colour image from sheet 05 and its matching relief map. Keep highlights and cast shadows out.
2. Rebuild the existing bench in the same generator. Leave an opening from x −0.70 to +0.23 m and at least 0.66 m under the apron. Inspect the work surface at the game and installation angles and check clearance numerically.

The bench comparison confirms the terminal needs to move left over the open bay when the pedestal is added. Use the 05 trestle and pulls. Keep the bench origin and the CRT bottom height fixed. Make each drawer a separate node, limit the pull to the worktop footprint and compare the same bench with and without the terminal.

### Review of generator v3 • 2 January 2027

[Compare sheet 01](https://files.threepipe.org/p/age-of-internet/references/v1/terminal-v3/examples/age-of-internet/index.html?seed=1984&lod=3&view=computer&angle=hero&compare=1) · [Rear](https://files.threepipe.org/p/age-of-internet/references/v1/renders/v3/rear.png) · [Bench only](https://files.threepipe.org/p/age-of-internet/references/v1/renders/v3/desk.png) · [Installed](https://files.threepipe.org/p/age-of-internet/references/v1/renders/v3/installed.png) · [Elevated](https://files.threepipe.org/p/age-of-internet/references/v1/renders/v3/game.png) · [Reference sheets and surface maps](https://files.threepipe.org/p/age-of-internet/references/v1/index.html)

Keep recipe v1, world 1984, crt-1 and LOD 3. The front comparison reuses the 1280 × 820 framing and key light above. The installed and elevated captures use square viewports and a 16° vertical lens. Select the bench or game angle and reset to restore the framing. The elevated view approximates the desks screenshot.

- **Terminal.** The slotted panels now reveal shadowed backs at an angle. The casing follows the taper and the lower seam wraps around the rear. The round socket and screw heads are visible with the power lead disconnected. The smaller window leaves more of the green glass clear. The workshop adds the window panorama and a local wear mask to the ABS maps. Standalone geometry retains fallback colours.
- **Bench.** The terminal sits 24 cm left of the bench centre over the open bay. The boarded surface stays 0.83 m above the garage floor, at 0.95 m including the slab. The oak colour and relief follow the boards. The right pedestal has three individual drawers with cup pulls. The wall shelf and loose tools remain studies.
- **Checks.** The terminal has 17,546 triangles, the bench 8,016 and the installed cutaway 27,194. All 32 tests passed, including 100 garage builds, ray checks of the vents and socket, and the same installed and standalone geometry. All four levels leave a clear 0.93 m wide by 0.66 m high knee space and over 3 cm in front of the keyboard. Captures use Chromium software WebGL. Hardware performance remains unmeasured.
- **Next review.** Reopen step 4 and sheet 01 before widening the seed review. Match the keycap edge highlights, contact wear around the dials and stripe, and the softer shadows beneath the case and lead. Check the installed lighting against sheet 05. Keep the stool separate. Both models remain in visual review.
