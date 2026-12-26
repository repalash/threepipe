# TODO: the managed vehicle grammar as a generator row

The vehicle grammar builds each vehicle at runtime. Its editor (releases/vehicles-023/studio.html?vehicle=gt&level=100)
picks a vehicle and a level of detail (0 to 100) and generates the model in the page. The catalog has the grammar's
GLBs as model rows: one per vehicle, with its levels, variants and releases as files (`lists/vehicle-grammar.json`).
It has the editor as a page row, whose `metadata.generator_todo` points here. It has no generator row yet.

To make one (a later task):

1. **The module.**
   - Build the grammar's runtime from the 023/024 source (`releases/vehicles-024/source.zip`; the recipe and vehicle
     modules: `recipe.js`, `fleet.js`, `truck.js`, `arc.js` and the rest) as a RuntimeGeneratorPlugin module.
   - It exports `generator` with the vehicles as an `enum` parameter and the level as a number, plus the grammar's own
     parameters.
   - Follow an existing module: `generators/treegen` (one module per preset with a shared chunk) and the props' modules
     in threepipe-webgi.
2. **Pin it.** Build into an a/ folder, add the folder's id to GENERATOR_FOLDERS (services/cloud/src/catalogRules.ts)
   and deploy. Then give the vehicle rows `metadata.generator` {url, sha256, chunks} with `npm run assets --
   patch-generators`, or a manifest list as treegen's.
   - The module can't stay on p/: /catalog runs only modules in GENERATOR_FOLDERS (its CSP).
3. **Check it.** The module must rebuild the recorded GLBs: the inventory lists 121 restored canonical models with
   their sha256, and the 023 fixtures were regenerated and matched against them. Use those as the test.
