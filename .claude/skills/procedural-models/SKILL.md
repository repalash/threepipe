---
name: procedural-models
description: How to make procedural 3D models (props, vehicles, buildings, plants) for threepipe's model library and generators that look like the real thing in photos, are true to size and have LODs. Use it before writing, changing or reviewing any procedural model or generator (threepipe-webgi worlds/props, worlds/generators, GeneratorPlugin, the asset inventory), and whenever a model "doesn't look like the real one". It holds the gates (a spec and parts list approved before any geometry; measured checks before "done"), the generator pipeline (build, check, GPU sheets, GLB export, publish, catalog), the anatomy rules, and what research found about matching real objects.
---

# Procedural models

A model is code with parameters that must look like photos of the real object, at its real size, in three levels
of detail, built the way the real object is built. This skill exists because models were made without it and
looked wrong: proportions eyeballed from perspective photos, details pasted on as flat stickers, judged by eye.

## The gates (do not skip; the person asked for them)

1. **Before any geometry: an approved spec.** Write `<id>.spec.md` next to the builder (see `references/spec.md`):
   - the truth: published dimensions with their sources; reference photos with licences; for each photo, its
     solved camera (below);
   - the parts list, built the way the real object is built (panels, frames, lamp housings, lenses, gaskets, the
     parts that hold the parts), each part sitting on another, with contacts and gaps written down;
   - which parts are child models (`b.child`), params, slots, presets, LOD plan, triangle budget;
   - the checks and their pass marks.
   Show it to the person and wait for their OK. No code before that.
2. **Before calling it done: measured checks, all passing**, with the numbers in the message:
   - envelope and landmarks against the spec (in code, from the geometry);
   - contact (nothing floats, nothing sinks), panel gaps, no clashes, winding;
   - against every reference photo: render with that photo's solved camera, overlay, and score the outline
     overlap (IoU) and the feature-line distance in cm; hold one photo back as a test;
   - close-ups of every junction (4x), on a real GPU;
   - `generators:check` with no warnings.
   Only then show sheets, and always with the numbers.

## Hard rules

- **Never eyeball a perspective photo.** Solve its camera from known points (wheel centres, contact points, roof,
  bumper ends; OpenCV PnP with focal length and distortion, or fSpy for a check), then measure in 3D. Scales differ
  across a perspective photo: a ruler from the wheelbase is wrong at the ends.
- **Truth first.** Published dimensions are hard constraints. Never guess a number a search can find.
- **The object explains itself.** Details are real geometry: grooves for shut lines (3-5 mm), lamps as housing +
  reflector + thick lens, grilles as slats in an opening with depth, glass with thickness and a frit band, seals and
  trim at their real size. Never a flat decal standing in for a part.
- **Surfaces from feature lines.** Few strong lines (shoulder, belt, glass line, sill, arch rims), smooth tensioned
  surfaces between them, crisp but rounded edges. Check highlights (zebra / environment) on the GPU.
- **Never software rendering** for looking at a model. Use the GPU host (see `references/pipeline.md`).
- **Re-read this skill and the model's spec after every context summary.** A summary loses them.
- **Ask, don't assume** when a choice is the person's (an approach, a reference, a structural change).

## The loop

1. Truth: dimensions and sources, reference photos (licence-checked), solved cameras.
2. Spec and parts list → approval.
3. Blockout at true size; overlay on every calibrated photo; fix proportions now (cheap now, expensive later).
4. Form: each part by its real construction; surfaces from feature lines.
5. Detail: real parts only (`references/craft.md`, the anatomy rules).
6. Look: material slots; paint, rubber, glass, chrome as their real materials.
7. Motion: moving parts and child models with pivots.
8. LOD: `references/lod.md`.
9. Review: `references/review.md`, the gate-2 checks, then a fresh-eyes review.
10. Record: the spec in the library's examples, the inventory status, the catalog.

## Where things are

- Model library: threepipe-webgi `examples/ssgi-demo/worlds/props/` (README: contract and conventions), generator
  wrapper `worlds/generators/propGenerator.ts`, `models.json`.
- GeneratorPlugin and the build/check scripts: threepipe `feat/generators-proto`.
- Pipeline, GPU host, sheets: `references/pipeline.md`.
- What research found about matching real objects (methods, tools, licences): `references/research.md`.
- Spec template: `references/spec.md`. Parts and child models: `references/parts.md`. Building the form and the
  anatomy rules: `references/craft.md`. LOD: `references/lod.md`. Reviewing: `references/review.md`. Reference sizes:
  `references/proportions.md`.
