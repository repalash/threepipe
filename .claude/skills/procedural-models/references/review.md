# Reviewing a model

How to prove a model is right. Numbers first, pictures second, a fresh pair of eyes last.

What studies of AI-written 3D code found (CADCodeVerify, LL3M, SceneCraft, 3DCodeBench, see the links at the end):
- The most common faults are **structural**: wrong part layout, and **parts that float** (legs not attached, handles
  in the air). Renders that "look fine" still had floating parts.
- A vision model reviewing its own renders answers spatial questions right only about two times in three.
  Use it for advice, not as proof.
- Planning an explicit part structure first, then a render → critique → fix loop, helped the most.
- Edit the parameters and code you have; do not regenerate from scratch.

So: check numbers in code, then look at pictures, then ask a reviewer who has not seen the code.

## 1. Numbers, in code

Run these on every build (a small check script next to the generator, or asserts in the builder):

- **Envelope.** The LOD 0 bounding box against the spec's `size`, within its tolerance.
  A number comes from the geometry, never from a picture.
- **Landmarks.** Measure them from the parts: wheelbase from the wheel nodes, track, ground clearance, seat height.
- **Counts.** 4 wheels, 4 doors, the right number of windows per floor.
- **Contact.** Every part touches its parent or its socket within the spec's `gap`. Nothing floats; the model
  stands on y = 0 (feet, tyres, a base). This is the check that catches the most common fault.
- **Clash.** No two unrelated parts cut through each other more than their allowed `overlap`.
- **Triangles per level**, with the ratios, against the LOD plan. Also the number of parts and slots.
- **Determinism.** The same params and seed give identical geometry. Different seeds (try 1, 42, 9999) keep the size and class.
- **Param extremes.** Build at every param's min and max (and a few mixes). Nothing breaks, nothing floats.
- **Mirrors and winding.** No closed part has a negative signed volume (inside out).

Trust a check only after you have seen it fail on a planted fault (move a wheel 5 cm up: does the contact check fail?).
Say what a check cannot see.

## 2. Pictures

Render on the GPU host (ijewelOS) for anything heavy. Software rendering is fine for a quick blockout check only.

Fixed views, every review, the same cameras each time so before and after compare:
- **Orthographic:** front, back, left, right, top, bottom. Flat black on grey for the silhouette pass.
- **Perspective:** front 3/4 and rear 3/4 at eye height; the game camera view from the spec.
- **Clay:** one neutral grey material, single-sided (double-sided hides inside-out faces), with a grazing light
  to show ripples and facets.
- **Close-ups** of every join from the spec's attach list, and of every sub-model.
- **LODs:** each level at its switch distance, side by side with the level before.
- **Motion:** each moving part at both ends of its travel (a door shut and fully open).

Read every image. Then list at most 5 gaps, most important first, in this order:
1. silhouette and proportion;
2. structure: missing parts, wrong placement, floating or sunk parts;
3. form: boxy where it should be shaped, facets, ripples, razor edges;
4. material and colour;
5. small detail.

Fix the top gaps in one batch, render again, compare with the last render.

## 3. Route each fault to its cause

Before fixing, name the cause, so the fix lands in the right place:
- **Ambiguity:** the spec does not say (ask, or record an assumption).
- **Decomposition:** a part is missing from the tree, or is a feature that should be a part.
- **Implementation:** the spec is right and the code is wrong.
- **Review setup:** the camera or light is misleading. Fix the view, not the model. Never move the camera to hide a fault.

## 4. A fresh reviewer

For a finished model, ask a fresh subagent to review. Give it only: the reference images (or the spec's
description), the renders, and the list of views. Not the code, not the spec numbers, not your opinion.
Ask it for at most 7 faults with where they are. Map each fault to a part id and fix it.

Also write 2 to 5 yes/no questions from the spec ("Do all 4 wheels touch the ground?", "Is the cabin narrower than
the body from the front?") and answer them from the renders. Fix every "no" and "unclear".

## 5. Keep the best, know when to stop

- Keep the best version (spec, code, renders) as the champion. A change that makes it worse is rolled back.
- Three tries in a row with no improvement means the approach is wrong. Step back and change how the part is built
  (a loft instead of a deformed box, a sub-model instead of inline parts), not the numbers.
- Dropping or shrinking a feature from the spec to get it working is a different design. Say so.

## 6. Report

When the model is done, report in the PR or the inventory note:
- the spec (or a link to it), with sources;
- envelope and landmark numbers measured against the spec;
- parts, slots, and triangles per level;
- the checks that ran and their numbers, and what they cannot see;
- links to the review renders (upload them to threepipe cloud, `b/<repo>/pr-<n>/...`);
- assumptions, and anything dropped.

## Sources

- CADCodeVerify (ICLR 2025): [arXiv 2410.05340](https://arxiv.org/abs/2410.05340)
- SceneCraft (ICML 2024): [arXiv 2403.01248](https://arxiv.org/abs/2403.01248)
- LL3M (2025): [arXiv 2508.08228](https://arxiv.org/abs/2508.08228)
- 3DCodeBench (2026): [arXiv 2606.01057](https://arxiv.org/abs/2606.01057)
- text-to-cad skill (planted-fault checks, numbers from geometry): [earthtojake/text-to-cad](https://github.com/earthtojake/text-to-cad)
- img2obj (blind reviewer, champion and rollback): [vinhhien112/img2obj](https://github.com/vinhhien112/img2obj)
- threejs-procedural-geometry (gates, single-sided clay): [scottstts/Threejs-Awesome-Graphics-Agent-Skills](https://github.com/scottstts/Threejs-Awesome-Graphics-Agent-Skills)
