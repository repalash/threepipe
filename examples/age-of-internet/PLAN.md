# Age of Internet • the first garage, 1975

Start with one place a player can recognise on the map and inspect down to the keys on the workbench. The same spot in a new game should feel like another owner's garage. Returning to a save should bring back the same building.

[Source pictures and game cameras](https://files.threepipe.org/p/age-of-internet/concept-art/index.html) · [Garage](https://files.threepipe.org/p/age-of-internet/concept-art/single/garage.jpg) · [Desks](https://files.threepipe.org/p/age-of-internet/concept-art/single/desks.jpg) · [Starting plot](https://files.threepipe.org/p/age-of-internet/concept-art/single/land.jpg)

## First playable view

Work on one garage, one desk and one computer together. Inspect them alone and assembled, using the same definitions. This catches oversized props, unreadable openings and blocked paths before building more families. Keep game-specific modules in this example. Use the generator contract in [generators](../../generators/README.md). Share proven parts with the city project through small modules, without requiring a separate city release or a game branch to run this page.

| Order | Deliverable | Evidence to advance |
| --- | --- | --- |
| 1 | Versioned appearance recipe, garage shell, computer, orbit view and a grid of 25 worlds | A numbered cell opens the same design and reloads from its link. Changing detail preserves door position, roof shape and computer finish. |
| 2 | Art pass on a single seed. Add the workbench, a working door, cutaway, wiring, meter, pressed seams, edge radii, labels and age from exposure. | Compare with the reference at the gameplay camera, then inspect all sides in raking light. Verify the CRT sits on the bench, the door clears it and the worker can reach it. |
| 3 | A second suburban lot, apple tree, garden edge, terrain and path. Add reference wipe, property locks and a side-by-side detail strip to the workshop. | Review the same 25 seeds in flat and afternoon light. Flag intersecting parts, repetition, floating props and unreadable silhouettes by seed. |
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

The first pass tests form and scale with flat material colours. A close-up finish, real device performance, neighbourhood constraints and integration with game saves still need review.
