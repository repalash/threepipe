---
name: procedural-models
description: How to make 3D models and sets of models for threepipe's free asset catalog and generators, true to size, built the way the real object is built, with three LODs and measured checks. Use it before writing, changing or reviewing any model, builder script, generator or model set (demos/props-set, the asset inventory, the catalog lists, RuntimeGeneratorPlugin), and whenever a model "doesn't look like the real one". It holds the gates (a spec approved before any geometry; measured checks before "done"), the current workflow on the modelling stack (builder, run.mjs checks, GPU review, catalog export), the anatomy rules, and what research found.
---

# Procedural models

A model is code with parameters that must match the real object: its real size, built the way it is built, in three
levels of detail, checked by measurement. This skill exists because models were made without it and looked wrong:
proportions eyeballed from perspective photos, details pasted on as flat stickers, judged by eye.

## The gates (do not skip; the person asked for them)

1. **Before any geometry: an approved spec** (`<set>.spec.md` next to the builders; template `references/spec.md`):
   - the truth: published dimensions with sources (standards, makers' sheets, rule books); reference photos with
     licences when the spec uses them, each with its solved camera;
   - the parts list, built the way the real object is built, each part sitting on another, contacts and gaps written down;
   - shared material slots, params, presets, LOD plan, triangle budgets;
   - the checks and their pass marks.
   Show it to the person and wait for their OK. No code before that.
2. **Before calling it done: every check passing**, with the numbers in the message:
   - envelope and landmarks against the spec, from the geometry (`run.mjs`);
   - contacts (nothing floats, nothing sinks), no clashes by real mesh intersection, closed and outward;
   - motion clears (doors, lids), pieces tile (kits), triangle budget per LOD;
   - against each reference photo the spec names: render with its solved camera, overlay, score outline overlap
     (IoU) and feature-line distance; hold one photo back as a test;
   - a look at renders on a real GPU (never software rendering), close-ups of the junctions.
   Only then show sheets, and always with the numbers.

## Hard rules

- **Truth first.** Published dimensions are hard constraints. Never guess a number a search can find. Record where
  the spec departs from a source, and why, in its "As built" section.
- **Never eyeball a perspective photo.** Solve its camera from known points (OpenCV PnP, or fSpy for a check), then
  measure in 3D.
- **The object explains itself.** Details are real geometry: grooves for shut lines (3-5 mm), lamps as housing +
  reflector + thick lens, grilles as slats in an opening with depth, glass with thickness. Never a flat decal
  standing in for a part.
- **Surfaces from feature lines.** Few strong lines, smooth tensioned surfaces between them, crisp rounded edges.
- **Never software rendering** for looking at a model: use the GPU host (`references/kernel-pipeline.md`).
- **No brands.** Generic shapes and colours from standards (MUTCD, RAL), no logos or trade dress.
- **Licences.** Check each source's licence on its own page (an asset pack's page, not the site's general page).
  Catalog files are CC BY 4.0, credit threepipe.
- **Re-read this skill and the set's spec after every context summary.** A summary loses them.
- **Ask, don't assume** when a choice is the person's (an approach, a reference, a structural change).

## The workflow (sets 1-3, 2026-12-16)

1. **Pick** from the asset inventory (`npm run assets:inventory -- pull`): high priority score, method `generator`
   or `kit`, with references to make it from. Each asset's `how` and `refs` say what is hard and what to use.
2. **Spec** the set → approval (gate 1).
3. **Build**: one module per model, `demos/props-set/<id>/<id>.mjs`, exporting `meta` and `build(b)`. `b` is the
   `Builder` of `demos/props-set/lib.mjs`: it collects modelling commands (`box`, `cyl`, `lathe`, `prismX/Y/Z`,
   `cut`, `attach`, `moves`, `slides`) and the checks (`envelope`, `landmark`, `contact`, `touches`, `allowOverlap`,
   `gapsUnder/Over`, `opening`, `budget`), plus `b.part` and `b.board` for standard parts (lumber, tubes, rails,
   fasteners, hinges: prefer them to hand-built boxes). `b.lod` is 0, 1 or 2. Metres, y up, origin on the ground at the centre of
   the footprint, front +z. Only shared slots from `SLOTS`; an unknown colour is refused.
4. **Check**: `node demos/props-set/run.mjs <id>` builds every LOD through the modelling CLI in Node, exports a GLB
   per LOD and scores the checks (`check-report.md`). Fix until all pass; re-run the earlier props after changing
   `lib.mjs` or `run.mjs` (their results must not change).
5. **Look** on the GPU host: sheets per model and a set scene with a 1.8 m figure for scale.
6. **Export**: `node demos/props-set/catalog.mjs --set <set>`: the catalog's GLB layout and a manifest; upload with
   `npm run cloud:upload` to `p/<set>-set/v<n>/`.
7. **Catalog**: a list in `scripts/sample-assets/lists/<set>.json`, previews rendered and uploaded, rows written
   (needs the admin token: ask). Then set the assets' inventory status to `done` with their model ids.
8. **Record**: the spec's "As built" numbers, open items in `issues/open/`, the stream doc, and one ledger line
   per set or model: `npm run assets:ledger -- record --assets <ids> --set <set> --method <method> --outcome
   <success|flawed|blocked|manual> --run tmp/props-set/<id> … --minutes … --tool-calls … --tokens-out … --note "…"`
   (agent numbers from the session's own usage: `get_session`, `list_events`). Report:
   https://files.threepipe.org/p/asset-factory/ledger.md (`npm run assets:ledger -- report --push`).

Details, commands and where the modelling stack is: `references/kernel-pipeline.md`.

## Where things are

- Builders, checks, export: `demos/props-set/` (`lib.mjs`, `run.mjs`, `catalog.mjs`, one folder per model, the
  set specs). Open items: `issues/open/props-set-catalog.md`.
- The modelling stack they run on: branch `modelling-editor` (mesh kernel, modelling commands, modelling CLI), not
  on master yet (the kernel lands first, PR #357).
- What to make and how: the asset inventory (https://files.threepipe.org/p/asset-inventory/index.md, `methods.md`,
  `references.md`, `eras.md`).
- Runtime generators: `RuntimeGeneratorPlugin` (master). Builders become generator modules once the stack lands.
- Spec template `references/spec.md`; parts and child models `references/parts.md`; form and the anatomy rules
  `references/craft.md`; LOD `references/lod.md`; review `references/review.md`; reference sizes
  `references/proportions.md`; research on matching real objects `references/research.md`.
- Frozen, do not add to: the webgi PropBuilder props library (`references/pipeline.md` describes it, for reading
  the 97 old models only).
